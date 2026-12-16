import { isAuthed } from '@/lib/auth';
import Login from '../../Login';
import Nav from '../../Nav';
import ExportsClient from './ExportsClient';

export const dynamic = 'force-dynamic';

export default async function ExportsPage() {
  if (!(await isAuthed())) return <Login />;
  return (
    <main className="wrap wide">
      <Nav active="exports" />
      <ExportsClient />
    </main>
  );
}
