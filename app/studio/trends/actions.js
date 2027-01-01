'use server';

import { requireAuth } from '@/lib/auth';
import { fetchTrending } from '@/lib/trends';
import { fetchAiNews, fetchAnimalNews, fetchDiscoverNews } from '@/lib/ainews';
import { CARD_CATEGORIES, categoryMix, isCategory } from '@/lib/work/cardCategory';
import { discoverAccount, discoverPost } from '@/lib/instagram';
import { readPostSlides } from '@/lib/ai';
import { igAccount } from '@/lib/channel';

/** 오늘 급상승 검색어 (30분 캐시) */
export async function loadTrending(geo = 'KR') {
  await requireAuth();
  try {
    return { items: await fetchTrending(geo === 'US' ? 'US' : 'KR'), at: Date.now() };
  } catch (e) {
    return { error: e.message, items: [] };
  }
}

const USERNAME = /^[A-Za-z0-9._]{1,30}$/;
const MAX_ACCOUNTS = 20;

/** 그 채널 계정 토큰, 없으면 다른 채널 계정 (business_discovery 는 어느 계정으로든 된다) */
function pickAcct(channel) {
  const mine = igAccount(channel === 'card' ? 'card' : 'toon');
  const other = igAccount(channel === 'card' ? 'toon' : 'card');
  return mine.token && mine.userId ? mine : other.token && other.userId ? other : null;
}

/**
 * 해외 인스타 게시물 번역: 장별 이미지 글자 + 캡션을 읽어 한국어로.
 * 이미지 읽기가 안 되면(Gemini 키 없음 등) 캡션만 돌려주고 readError 로 이유를 알린다.
 */
export async function translatePost(username, mediaId, channel = 'card') {
  await requireAuth();
  const acct = pickAcct(channel);
  if (!acct) return { error: '인스타 토큰이 연결되지 않았어요.' };
  const u = String(username || '').trim().replace(/^@/, '').toLowerCase();
  if (!USERNAME.test(u)) return { error: '계정명이 올바르지 않아요.' };
  let post;
  try {
    post = await discoverPost(u, String(mediaId || ''), acct);
  } catch (e) {
    return { error: e.message };
  }
  let read = null;
  let readError = '';
  try {
    const images = [];
    for (const url of post.images) {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 4_000_000) continue;
      images.push({ mimeType: (r.headers.get('content-type') || 'image/jpeg').split(';')[0], data: buf.toString('base64') });
    }
    if (!images.length) throw new Error('게시물 이미지를 내려받지 못했어요.');
    read = await readPostSlides({ images, caption: post.caption, account: u });
  } catch (e) {
    readError = e.message;
  }
  return { post, read, readError };
}

/** 워치리스트 계정들의 최근 게시물. 계정별 오류는 따로 돌려준다. */
export async function loadWatchlist(usernames, channel = 'toon') {
  await requireAuth();
  // 그 채널 계정 토큰으로 조회하고, 없으면 다른 채널 계정으로 (business_discovery는 어느 계정으로든 된다)
  const acct = pickAcct(channel);
  if (!acct) return { error: '인스타 토큰이 연결되지 않았어요.', accounts: [] };
  const list = [...new Set((Array.isArray(usernames) ? usernames : []).map((u) => String(u).trim().replace(/^@/, '').toLowerCase()))]
    .filter((u) => USERNAME.test(u))
    .slice(0, MAX_ACCOUNTS);
  const accounts = new Array(list.length);
  let i = 0;
  async function worker() {
    while (i < list.length) {
      const idx = i++;
      const u = list[idx];
      try {
        const a = await discoverAccount(u, 12, acct);
        accounts[idx] = {
          ...a,
          media: a.media.map((m) => ({
            id: m.id,
            permalink: m.permalink,
            caption: (m.caption || '').slice(0, 600),
            timestamp: m.timestamp,
            type: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : 'feed',
            likes: m.like_count ?? null,
            comments: m.comments_count ?? null,
            thumb: m.thumbnail_url || (m.media_type === 'VIDEO' ? '' : m.media_url) || '',
          })),
        };
      } catch (e) {
        accounts[idx] = { username: u, error: /business|nonexist|Invalid user|cannot be found/i.test(e.message) ? '비즈니스·크리에이터 계정이 아니거나 없는 계정이에요.' : e.message, media: [] };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker));
  return { accounts, at: Date.now() };
}

const cleanTerms = (v) =>
  (Array.isArray(v) ? v : [])
    .map((x) => String(x).trim().slice(0, 30))
    .filter(Boolean)
    .slice(0, 12)
    .map((x) => (/\s/.test(x) && !/^".*"$/.test(x) ? `"${x}"` : x));

/** AI 소식. group: kr | global | official | community, terms: 검색어 (한국·해외 뉴스만 씀) */
export async function loadAiNews(group, terms = {}) {
  await requireAuth();
  const g = ['kr', 'global', 'official', 'community'].includes(group) ? group : 'kr';
  try {
    return { ...(await fetchAiNews(g, { kr: cleanTerms(terms.kr), en: cleanTerms(terms.en) })), at: Date.now() };
  } catch (e) {
    return { items: [], errors: [e.message] };
  }
}

/** 동물 소식. group: kr | global | media | science, terms: 검색어 (한국·해외 뉴스 검색만 씀) */
export async function loadAnimalNews(group, terms = {}) {
  await requireAuth();
  const g = ['kr', 'global', 'media', 'science'].includes(group) ? group : 'kr';
  try {
    return { ...(await fetchAnimalNews(g, { kr: cleanTerms(terms.kr), en: cleanTerms(terms.en) })), at: Date.now() };
  } catch (e) {
    return { items: [], errors: [e.message] };
  }
}

const SERVICE_KR = ['챗GPT', '제미나이', '클로드', '오픈AI', '앤트로픽', '퍼플렉시티', 'AI 기능', 'AI 출시', 'AI 에이전트'];

/** 카테고리별 소식 받기 (AI·기술은 기존 AI 소식에서) */
async function categoryNews(id, n) {
  const pick = (r, k) => (r.status === 'fulfilled' ? r.value.items.slice(0, k) : []);
  if (id === 'ai') {
    const [kr, global, official] = await Promise.allSettled([fetchAiNews('kr', { kr: SERVICE_KR }), fetchAiNews('global'), fetchAiNews('official')]);
    return [...pick(global, Math.ceil(n * 0.5)), ...pick(official, Math.ceil(n * 0.2)), ...pick(kr, Math.ceil(n * 0.3))];
  }
  const [r] = await Promise.allSettled([fetchDiscoverNews(id)]);
  return pick(r, n);
}

/**
 * 어쩌다 발견 소재 추천용 프롬프트 (오늘의 해외 소식 5개 카테고리 + 최근에 만든 카드뉴스 + 토픽).
 * mix 를 주면 카테고리별 개수를 그대로 따르고, 없으면 count 를 기본 비율·요일 집중으로 나눈다.
 * AI 호출은 브라우저가 aiDraft 로 하거나, 키가 없으면 프롬프트를 복사해 쓴다.
 * @param {{ system?: string, recent?: string[], topics?: { keywords?: string[] }[], count?: number, mix?: Record<string, number> }} [opts]
 */
export async function cardRecommendPrompt({ system = '', recent = [], topics = [], count = 3, mix } = {}) {
  await requireAuth();
  const n = Math.min(10, Math.max(1, Math.round(Number(count)) || 3));
  const want = mix && typeof mix === 'object' ? Object.fromEntries(Object.entries(mix).filter(([k, v]) => isCategory(k) && Number(v) > 0).map(([k, v]) => [k, Math.min(10, Math.round(Number(v)))])) : categoryMix(n);
  const total = Object.values(want).reduce((a, x) => a + x, 0) || n;
  // 고를 소재가 많은 카테고리일수록 소식을 넉넉히, 하나도 안 고르는 카테고리는 조금만(다른 칸이 모자랄 때 대신 쓰게)
  const lists = await Promise.all(CARD_CATEGORIES.map((c) => categoryNews(c.id, want[c.id] ? 8 + want[c.id] * 3 : 4)));
  let i = 0;
  const news = CARD_CATEGORIES.flatMap((c, k) => lists[k].map((x) => ({ i: ++i, category: c.id, title: x.title, source: x.source, url: x.url, at: x.at })));
  const kw = (Array.isArray(topics) ? topics : []).flatMap((t) => (Array.isArray(t?.keywords) ? t.keywords : [])).filter((k) => typeof k === 'string').slice(0, 40);
  const quota = CARD_CATEGORIES.filter((c) => want[c.id]).map((c) => `${c.label}(${c.id}) ${want[c.id]}개`).join(', ');
  const prompt = `${String(system).slice(0, 3000)}

[작업: 어쩌다 발견 소재 추천]
채널: 고양이를 비롯한 동물 소식과 세상의 신기한 사실을 발견하는 해외 지식 큐레이션 채널.
보는 사람: 동물을 좋아하는 호기심 많은 20~40대. 팔로우해 두면 매일 하나씩 신기한 사실을 알게 되는 채널이 목표.
오늘 날짜: ${new Date().toISOString().slice(0, 10)}

[카테고리]
${CARD_CATEGORIES.map((c) => `- ${c.id} · ${c.label}: ${c.desc}`).join('\n')}

[오늘 해외 소식 — 번호로 인용할 것]
${CARD_CATEGORIES.map((c) => {
  const rows = news.filter((x) => x.category === c.id);
  return `## ${c.label}\n${rows.map((x) => `${x.i}. ${x.title} (${x.source}${x.at ? `, ${x.at.slice(0, 10)}` : ''})`).join('\n') || '(오늘 없음)'}`;
}).join('\n\n')}

[최근에 만든 카드뉴스 — 겹치지 않게]
${(Array.isArray(recent) ? recent : []).slice(0, 30).map((t) => `- ${String(t).slice(0, 80)}`).join('\n') || '(없음)'}
${kw.length ? `\n[관심 키워드]\n${kw.join(', ')}\n` : ''}
위 소식에서 카드뉴스 소재 ${total}개를 골라라. 카테고리별 개수: ${quota}. 어떤 카테고리에 쓸 만한 소식이 없으면 다른 카테고리에서 채우고 그 소재의 category를 실제 카테고리로 적는다. 소재끼리 같은 소식을 다루지 않는다.
- "와, 진짜?" 하고 저장·공유하고 싶어지는 것을 고른다. 단순 업계 소식·실적·주가·정치 뉴스는 고르지 않는다.
- 해외 게시물을 번역만 하는 계정과 달라야 한다: 같은 소식을 다룬 다른 기사·연구가 있으면 그 번호도 sources에 넣는다(숨겨진 이야기·팩트체크 장에 쓴다). 가능하면 2개 이상.
- sources에는 근거가 된 소식 번호만. 소식에 없는 사실·수치를 지어내지 말 것.
- 출처를 따져라: 공식 발표·연구 기관·주요 매체를 우선한다. 낯선 사이트 하나만 다루고 제목이 자극적인 소식("충격", "Shocking" 등)은 고르지 않는다. 바이럴 사이트(Bored Panda 등) 소식은 원본 출처가 확인될 때만.
- hooks: 표지 후킹 제목 후보 3개(각 22자 안팎, 질문·반전형, 예: "2028년, 고양이와 대화한다?"). 첫 번째가 가장 좋은 것.
- viral: 저장·공유될 가능성 1~5와 이유 한 줄.
- check: 만들기 전에 확인해야 할 것(원 연구가 있는지, 수치가 맞는지, 오래된 소식의 재탕은 아닌지 등).

출력은 아래 형식의 JSON 하나만.
{"topics":[{"category":"ai|animal|science|world|trivia","title":"작업 제목","hooks":["후킹 제목 1","후킹 제목 2","후킹 제목 3"],"angle":"무엇을 어떤 흐름으로 알려 줄지 한두 문장","sources":[1],"viral":{"score":4,"why":"이유 한 줄"},"check":"확인할 것","why":"왜 지금 이 소재인지"}]}`;
  return { prompt, news, mix: want };
}

/**
 * 시즌 캘린더: 내 지난 게시물 중 시즌 말이 들어간 것의 성과.
 * seasons = [{ id, words }] → { [id]: [{ caption, permalink, timestamp, views, shares, reach, reels }] }
 */
export async function seasonHistory(seasons = [], channel = 'toon') {
  await requireAuth();
  const { collectPosts } = await import('@/lib/sync');
  try {
    const posts = await collectPosts(channel === 'card' ? 'card' : 'toon');
    const out = {};
    for (const s of seasons) {
      const words = (s.words || []).filter(Boolean);
      out[s.id] = posts
        .filter((p) => words.some((w) => (p.caption || '').includes(w)))
        .map((p) => ({
          caption: (p.caption || '').split('\n').find((l) => l.trim()) || '',
          permalink: p.permalink,
          timestamp: p.timestamp,
          views: p.insights?.views ?? null,
          shares: p.insights?.shares ?? null,
          reach: p.insights?.reach ?? null,
          reels: p.media_product_type === 'REELS',
        }))
        .sort((a, b) => (b.views || 0) - (a.views || 0))
        .slice(0, 3);
    }
    return { history: out, total: posts.length };
  } catch (e) {
    return { error: e.message };
  }
}

/* ───────── 매일 소재 리포트 (Vercel Blob 에 저장, 매일 아침 7시 자동 조사) ───────── */

export async function dailyReportsLoad() {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  if (!m.blobReady()) return { error: '서버 저장소(Vercel Blob)가 연결되지 않았어요.', reports: [], brief: '' };
  try {
    const [reports, brief] = await Promise.all([m.listReports(30), m.getBrief()]);
    return { reports, brief };
  } catch (e) {
    return { error: e.message, reports: [], brief: '' };
  }
}

/** 지금 조사하기 (자동 조사와 같은 흐름) */
export async function dailyReportRun(extraTitles = []) {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  try {
    return { saved: await m.runDailyReport({ via: 'ai', extraTitles: Array.isArray(extraTitles) ? extraTitles.slice(0, 80) : [] }) };
  } catch (e) {
    return { error: e.message };
  }
}

/** 다른 소재 더 찾기 (오늘 리포트에 새 묶음을 덧붙인다) */
export async function dailyReportMore(extraTitles = []) {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  try {
    return { saved: await m.moreDailyIdeas({ extraTitles: Array.isArray(extraTitles) ? extraTitles.slice(0, 80) : [] }) };
  } catch (e) {
    return { error: e.message };
  }
}

export async function dailyReportPrompt(extraTitles = []) {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  return { prompt: await m.makePrompt(Array.isArray(extraTitles) ? extraTitles.slice(0, 80) : []) };
}

/** 붙여넣은 결과 저장, 브라우저에만 있던 옛 리포트 옮기기 */
export async function dailyReportSave(rec) {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  try {
    return { saved: await m.saveReport({ ...rec, date: rec?.date || m.todayKST() }) };
  } catch (e) {
    return { error: e.message };
  }
}

export async function dailyReportAnswer(date, answer) {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  try {
    return { saved: await m.setAnswer(String(date), answer) };
  } catch (e) {
    return { error: e.message };
  }
}

export async function dailyBriefSave(text) {
  await requireAuth();
  const m = await import('@/lib/dailyReports');
  try {
    return { brief: await m.setBrief(text) };
  } catch (e) {
    return { error: e.message };
  }
}
