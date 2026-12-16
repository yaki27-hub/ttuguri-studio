'use server';

import { requireAuth } from '@/lib/auth';
import { getInbox, inboxReady, listInbox, markMade } from '@/lib/notionInbox';

// 모두 로그인(대시보드 비밀번호) 확인 뒤에만. 오류 메시지에 토큰·요청 내용은 넣지 않는다.
const fail = (e) => ({ error: e instanceof Error ? e.message.replace(/Bearer\s+\S+/g, '') : '알 수 없는 오류' });

export async function inboxList() {
  await requireAuth();
  if (!inboxReady()) return { error: 'NOTION_TOKEN 환경변수가 없어요.' };
  try {
    return { items: await listInbox() };
  } catch (e) {
    return fail(e);
  }
}

export async function inboxGet(pageId) {
  await requireAuth();
  if (!/^[0-9a-f-]{32,36}$/i.test(String(pageId))) return { error: '잘못된 페이지 ID예요.' };
  try {
    return await getInbox(pageId);
  } catch (e) {
    return fail(e);
  }
}

export async function inboxMarkMade(pageId, episodeId) {
  await requireAuth();
  if (!/^[0-9a-f-]{32,36}$/i.test(String(pageId)) || !/^[0-9a-z-]{8,64}$/i.test(String(episodeId))) return { error: '잘못된 요청이에요.' };
  try {
    return await markMade(pageId, episodeId);
  } catch (e) {
    return fail(e);
  }
}
