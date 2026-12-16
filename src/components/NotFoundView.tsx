import Link from 'next/link';
import { Nav } from './Nav';

export function NotFoundView() {
  return (
    <div className="page">
      <Nav current={null} />
      <main
        className="page-main"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 14 }}
      >
        <img src="/icons/croc-thumb-down.svg" alt="" width={140} height={140} />
        <h1 className="page-title">Nothing to see here</h1>
        <p className="page-lede" style={{ margin: 0 }}>
          This shot was taken down, or the link is wrong.
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Link href="/" className="button-primary">
            Vote on shots
          </Link>
          <Link href="/top" className="button-glass glass">
            Hall of Fame
          </Link>
        </div>
      </main>
    </div>
  );
}
