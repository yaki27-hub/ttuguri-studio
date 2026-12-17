import { isAuthed } from '@/lib/auth';
import Login from '../../Login';
import Nav from '../../Nav';
import InboxClient from './InboxClient';
import { inboxReady } from '@/lib/notionInbox';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export default async function InboxPage() {
  if (!(await isAuthed())) return <Login />;
  return (
    <main className="wrap wide">
      <Nav active="inbox" />
      <InboxClient ready={inboxReady()} />
    </main>
  );
}
