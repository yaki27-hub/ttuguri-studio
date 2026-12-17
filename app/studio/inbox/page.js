import { redirect } from 'next/navigation';
import { isAuthed } from '@/lib/auth';
import { getChannel } from '@/lib/channel-server';
import Login from '../../Login';
import Nav from '../../Nav';
import InboxClient from './InboxClient';
import { inboxReady } from '@/lib/notionInbox';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export default async function InboxPage() {
  if (!(await isAuthed())) return <Login />;
  // 수집함은 카드뉴스 전용: 인스타툰 채널로 바꾸면 작업으로 보낸다
  if ((await getChannel()) !== 'card') redirect('/studio/work');
  return (
    <main className="wrap wide">
      <Nav active="inbox" />
      <InboxClient ready={inboxReady()} />
    </main>
  );
}
