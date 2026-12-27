// 노션 '동물뉴스 수집함' 읽기·쓰기 (서버 전용).
// 폰에서는 노션 앱 공유 메뉴로 이 DB에 링크를 저장하고, PC의 스튜디오는 여기서 소재를 골라 카드뉴스로 만든다.
// 앱이 바꾸는 칸은 '발행 상태'(수집됨·선정 → 제작 중)와 '스튜디오 편 ID' 두 개뿐이다.
import { notion, rich, status } from './notion';
import { toInboxBlocks } from './work/inboxParse';

/** 기본값: 콘텐츠 스튜디오 / 동물뉴스 수집함 */
export const DEFAULT_INBOX_DATA_SOURCE_ID = '438eeee4-e5b1-81b0-9868-000bbafcafff';
export const inboxDataSourceId = () => process.env.NOTION_INBOX_DATA_SOURCE_ID || DEFAULT_INBOX_DATA_SOURCE_ID;
export const inboxReady = () => Boolean(process.env.NOTION_TOKEN);

/** 노션 열 이름 (노션에서 이름을 바꾸면 여기도 같이 바꿀 것) */
export const IP = {
  title: '제목',
  status: '발행 상태',
  rights: '사진 이용권',
  dup: '중복 확인',
  route: '수집경로',
  cute: '귀여움',
  animal: '동물',
  source: '출처',
  link: '링크',
  instagram: '인스타그램 링크',
  photo: '원본 사진',
  memo: '메모',
  fact: '팩트체크 완료',
  planned: '발행 예정일',
  studioId: '스튜디오 편 ID',
  collected: '수집일',
  // 성과 (발행 뒤 직접 적는 칸)
  publishedAt: '실제 발행일',
  checkedAt: '성과 확인일',
  views: '조회수',
  reach: '도달 수',
  likes: '좋아요',
  comments: '댓글 수',
  shares: '공유',
  saves: '저장',
  follows: '신규 팔로워',
};

/** 앱이 '제작 중'으로 올려도 되는 상태 (발행 완료·보류는 건드리지 않는다) */
const RAISE_FROM = ['수집됨', '선정', ''];

const plain = (prop) => (prop?.rich_text || prop?.title || []).map((t) => t.plain_text).join('');

/** 숫자 칸: 비어 있으면 null (0과 구분) */
const num = (prop) => (typeof prop?.number === 'number' ? prop.number : null);

function toItem(page) {
  const p = page.properties || {};
  return {
    id: page.id,
    url: page.url,
    title: plain(p[IP.title]) || '(제목 없음)',
    status: p[IP.status]?.status?.name || '',
    rights: p[IP.rights]?.select?.name || '',
    dup: p[IP.dup]?.select?.name || '',
    route: p[IP.route]?.select?.name || '',
    cute: p[IP.cute]?.select?.name || '',
    animal: plain(p[IP.animal]),
    source: plain(p[IP.source]),
    link: p[IP.link]?.url || '',
    instagram: p[IP.instagram]?.url || '',
    photo: p[IP.photo]?.url || '',
    memo: plain(p[IP.memo]),
    fact: !!p[IP.fact]?.checkbox,
    planned: p[IP.planned]?.date?.start || null,
    studioId: plain(p[IP.studioId]).trim(),
    collected: p[IP.collected]?.created_time || page.created_time,
    publishedAt: p[IP.publishedAt]?.date?.start || null,
    checkedAt: p[IP.checkedAt]?.date?.start || null,
    perf: {
      views: num(p[IP.views]),
      reach: num(p[IP.reach]),
      likes: num(p[IP.likes]),
      comments: num(p[IP.comments]),
      shares: num(p[IP.shares]),
      saves: num(p[IP.saves]),
      follows: num(p[IP.follows]),
    },
  };
}

/** 수집함 전체 (최근 수집 순, 최대 500개) */
export async function listInbox() {
  const out = [];
  let cursor;
  do {
    const json = await notion(`data_sources/${inboxDataSourceId()}/query`, 'POST', {
      page_size: 100,
      sorts: [{ timestamp: 'created_time', direction: 'descending' }],
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    out.push(...json.results.map(toItem));
    cursor = json.has_more ? json.next_cursor : undefined;
  } while (cursor && out.length < 500);
  return out;
}

/** 한 페이지: 속성 + 본문 블록(1단계) */
export async function getInbox(pageId) {
  const page = await notion(`pages/${pageId}`);
  const parent = page.parent?.data_source_id || page.parent?.database_id;
  // 수집함이 아닌 페이지는 읽지 않는다
  if (page.parent?.data_source_id && parent.replace(/-/g, '') !== inboxDataSourceId().replace(/-/g, '')) throw new Error('동물뉴스 수집함의 페이지가 아니에요.');
  const results = [];
  let cursor;
  do {
    const json = await notion(`blocks/${pageId}/children?page_size=100${cursor ? `&start_cursor=${cursor}` : ''}`);
    results.push(...json.results);
    cursor = json.has_more ? json.next_cursor : undefined;
  } while (cursor);
  return { item: toItem(page), blocks: toInboxBlocks(results) };
}

/** [카드뉴스로 만들기] 뒤: 스튜디오 편 ID 기록, 수집됨·선정이면 제작 중으로 */
export async function markMade(pageId, episodeId) {
  const page = await notion(`pages/${pageId}`);
  const cur = page.properties?.[IP.status]?.status?.name || '';
  const props = { [IP.studioId]: rich(episodeId) };
  if (RAISE_FROM.includes(cur)) props[IP.status] = status('제작 중');
  await notion(`pages/${pageId}`, 'PATCH', { properties: props });
  return { status: props[IP.status] ? '제작 중' : cur };
}
