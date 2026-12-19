'use server';

import { requireAuth } from '@/lib/auth';
import { generateJSON, generateImage } from '@/lib/ai';
import { listEpisodes, createEpisode, appendText, getPageText, getEpisode, trashPage, P, title, num, status, select } from '@/lib/notion';
import { fetchArticle } from '@/lib/article';
import { fetchPhoto, listPhotos } from '@/lib/photo';
import { parseIgPostUrl, readIgPost } from '@/lib/igpage';
import { discoverAccountDeep } from '@/lib/instagram';
import { igAccount } from '@/lib/channel';

/**
 * 작업실 초안 생성. 프롬프트는 브라우저의 설정·원문으로 만든다(수동 복사용과 동일).
 * 결과는 바로 적용하지 않고 초안으로만 돌려준다.
 */
export async function aiDraft(prompt) {
  await requireAuth();
  const text = String(prompt || '');
  if (!text.trim()) return { error: '프롬프트가 비어 있어요.' };
  if (text.length > 40000) return { error: '프롬프트가 너무 길어요.' };
  try {
    const output = await generateJSON({
      system: '너는 인스타툰 제작 보조다. 요청한 JSON 형식만 출력한다. 모든 답은 한국어로 쓴다.',
      prompt: text,
      temperature: 0.8,
    });
    return { output };
  } catch (e) {
    return { error: e.message };
  }
}

/** 작업실에서 저장한 메모를 노션 "아이디어" 행으로도 남긴다 */
export async function addNotionMemo(memo) {
  await requireAuth();
  const text = String(memo || '').trim();
  if (!text) return { error: '메모가 비어 있어요.' };
  try {
    const episodes = await listEpisodes();
    const ep = await createEpisode({
      [P.title]: title(text.slice(0, 200)),
      [P.number]: num(Math.max(0, ...episodes.map((e) => e.number || 0)) + 1),
      [P.status]: status('아이디어'),
      [P.origin]: select('실제 경험'),
    });
    // 제목은 200자까지라 긴 메모는 본문에 전체를 남긴다 (다른 기기에서 불러올 때 씀)
    if (text.length > 200) await appendText(ep.id, text).catch(() => {});
    return { id: ep.id };
  } catch (e) {
    return { error: e.message };
  }
}

/** 노션 에피소드 DB 의 ‘아이디어’ 행 (다른 기기에서 저장한 소재 메모를 이 기기 작업실로 불러올 때) */
export async function listNotionIdeas() {
  await requireAuth();
  try {
    const rows = (await listEpisodes()).filter((e) => e.status === '아이디어').sort((a, b) => (b.createdTime || '').localeCompare(a.createdTime || ''));
    const ideas = await Promise.all(
      rows.slice(0, 60).map(async (e) => {
        let memo = e.title === '(제목 없음)' ? '' : e.title;
        // 제목이 잘린 긴 메모는 본문에서 전체를 읽는다
        if (memo.length >= 200) memo = (await getPageText(e.id).catch(() => '')) || memo;
        return { id: e.id, memo, createdTime: e.createdTime, url: e.url };
      }),
    );
    return { ideas: ideas.filter((i) => i.memo.trim()) };
  } catch (e) {
    return { error: e.message };
  }
}

/** 노션 ‘아이디어’ 행을 휴지통으로. 아이디어 단계가 아닌 행(스토리·업로드 완료 등)은 지우지 않는다 */
export async function trashNotionIdea(pageId) {
  await requireAuth();
  try {
    const ep = await getEpisode(String(pageId || ''));
    if (ep.status !== '아이디어') return { error: `‘${ep.status || '상태 없음'}’ 단계라 지우지 않았어요. 노션에서 직접 정리해 주세요.` };
    await trashPage(ep.id);
    return { ok: true };
  } catch (e) {
    return { error: e.message };
  }
}

const MAX_REFS = 4;
const MAX_REF_BYTES = 900_000; // base64 기준. 브라우저에서 줄여서 보낸다 (요청 전체 4.5MB 제한)

/** 기사 본문 가져오기 (카드뉴스 메모 단계). 실패하면 error 로 이유를 돌려준다 */
export async function readArticle(url) {
  await requireAuth();
  try {
    return { article: await fetchArticle(String(url || '')) };
  } catch (e) {
    return { error: e.name === 'TimeoutError' ? '기사 페이지가 15초 안에 열리지 않았어요. 본문을 붙여넣어 주세요.' : e.message };
  }
}

/** 원본 사진 가져오기 (사진 주소 또는 기사 주소의 대표 사진). 브라우저가 받아서 장에 첨부한다 */
export async function readPhoto(url) {
  await requireAuth();
  try {
    return { photo: await fetchPhoto(String(url || '')) };
  } catch (e) {
    return { error: photoError(e) };
  }
}

const photoError = (e) => (e.name === 'TimeoutError' ? '15초 안에 받지 못했어요. 사진을 직접 받아 첨부해 주세요.' : e.code === 'ENOTFOUND' ? '주소를 찾을 수 없어요.' : e.message);

/**
 * 인스타그램 게시물의 사진들. 프로페셔널 계정이면 공식 API로 여러 장 전부,
 * 아니면(개인 계정·최근 30개 밖·토큰 없음) 공개 페이지의 첫 장만.
 */
async function igPhotos(url) {
  const p = parseIgPostUrl(url);
  if (!p) throw new Error('인스타그램은 게시물 주소(…/p/… 또는 …/reel/…)만 가져올 수 있어요.');
  const post = await readIgPost(url);
  const account = post?.account || p.account;
  let images = [];
  let note = '';
  if (account) {
    for (const acct of [igAccount('card'), igAccount('toon')].filter((a) => a.token && a.userId)) {
      try {
        const bd = await discoverAccountDeep(account, 30, acct);
        const m = bd.media.find((x) => String(x.permalink || '').includes(`/${p.code}`));
        if (m) {
          const kids = (m.children?.data || []).filter((c) => c.media_type !== 'VIDEO' && c.media_url).map((c) => c.media_url);
          images = kids.length ? kids : [m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url].filter(Boolean);
        } else note = '이 계정의 최근 30개 게시물 안에 없어서 첫 장만 가져왔어요.';
        break;
      } catch {
        note = '개인 계정이거나 공식 경로로 읽을 수 없어서 첫 장만 가져왔어요.';
      }
    }
  }
  if (!images.length && post?.image) images = [post.image];
  if (!images.length) throw new Error('이 게시물의 사진을 읽지 못했어요. 비공개이거나 인스타그램이 막았을 수 있어요. 사진을 직접 받아 첨부해 주세요.');
  if (images.length > 1) note = '';
  return { images: images.slice(0, 10), site: account ? `@${account} (인스타그램)` : '인스타그램', pageUrl: `https://www.instagram.com/${p.kind}/${p.code}/`, instagram: true, note };
}

/** 주소에 있는 사진 목록 (기사·공식 사이트·사진 주소·인스타그램 게시물). 받지는 않고 주소만 돌려준다 */
export async function findPhotos(url) {
  await requireAuth();
  try {
    const u = String(url || '').trim();
    if (/^https?:\/\/([^/]+\.)?instagram\.com\//i.test(u)) return { found: await igPhotos(u) };
    return { found: { ...(await listPhotos(u)), instagram: false, note: '' } };
  } catch (e) {
    return { error: photoError(e) };
  }
}

/** 장(컷) 이미지 생성. 결과는 바로 저장하지 않고 돌려주기만 한다 (브라우저가 첨부) */
export async function aiImage(prompt, refs = [], aspectRatio = '4:5') {
  await requireAuth();
  const text = String(prompt || '');
  if (!text.trim()) return { error: '프롬프트가 비어 있어요.' };
  if (text.length > 8000) return { error: '프롬프트가 너무 길어요.' };
  const list = (Array.isArray(refs) ? refs : [])
    .slice(0, MAX_REFS)
    .filter((r) => r && /^image\/(png|jpeg|webp)$/.test(r.mimeType) && typeof r.data === 'string' && r.data.length <= MAX_REF_BYTES);
  // 1:1·4:5 = 컷·카드, 3:2 = 캐릭터 시트
  const ratio = ['1:1', '4:5', '3:2'].includes(aspectRatio) ? aspectRatio : '4:5';
  try {
    return await generateImage({ prompt: text, refs: list, aspectRatio: ratio });
  } catch (e) {
    return { error: e.message };
  }
}
