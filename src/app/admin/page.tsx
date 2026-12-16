import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { adminState } from '@/lib/admin';
import { REPORT_REASONS, type ReportReason } from '@/lib/config';
import { listAdminPhotos, type AdminTab } from '@/lib/photos';
import { AdminActions } from './AdminActions';
import { SignInForm } from './SignInForm';
import styles from './admin.module.css';

export const metadata: Metadata = { title: 'Moderation', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ tab?: string; error?: string }> };

const TABS: { tab: AdminTab; label: string }[] = [
  { tab: 'reported', label: 'Reported' },
  { tab: 'hidden', label: 'Hidden' },
  { tab: 'recent', label: 'Recent' },
];

export default function AdminPage({ searchParams }: Props) {
  return (
    <div className="page">
      <Nav current="admin" />
      <main className="page-main">
        <h1 className="page-title">Moderation</h1>
        <Suspense fallback={<p className="page-lede">Checking who you are…</p>}>
          <Admin searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Admin({ searchParams }: Props) {
  const [state, params] = await Promise.all([adminState(), searchParams]);

  if (state.kind === 'signed-out') {
    return (
      <>
        <p className="page-lede">Only the site owner can use this page.</p>
        <SignInForm linkError={params.error === 'link'} />
      </>
    );
  }

  if (state.kind === 'not-admin') {
    return (
      <>
        <p className="page-lede">{state.email} isn’t an admin.</p>
        <SignOut />
      </>
    );
  }

  const tab: AdminTab = TABS.some((t) => t.tab === params.tab) ? (params.tab as AdminTab) : 'reported';
  const photos = await listAdminPhotos(tab);

  return (
    <>
      <div className={styles.bar}>
        <nav aria-label="Moderation" className={styles.tabs}>
          {TABS.map((t) => (
            <Link
              key={t.tab}
              href={`/admin?tab=${t.tab}`}
              className={`${styles.tab} ${t.tab === tab ? `glass ${styles.tabCurrent}` : ''}`}
              aria-current={t.tab === tab ? 'page' : undefined}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <div className={styles.who}>
          <span>{state.email}</span>
          <SignOut />
        </div>
      </div>

      {photos.length === 0 ? (
        <p className="page-lede">
          {tab === 'reported' ? 'No reports. All quiet.' : tab === 'hidden' ? 'Nothing is hidden.' : 'No shots yet.'}
        </p>
      ) : (
        <ul className={styles.list}>
          {photos.map((p) => (
            <li key={p.id} className={styles.row}>
              <Link href={p.hidden ? p.url : `/p/${p.id}`} className={styles.thumb} target="_blank" rel="noreferrer">
                <Image src={p.url} alt="" fill sizes="112px" className={styles.thumbImage} />
              </Link>
              <div className={styles.info}>
                <p className={styles.caption}>
                  {p.caption || <span className={styles.muted}>No caption</span>}
                  {p.hidden && <span className={styles.badge}>Hidden</span>}
                </p>
                <p className={styles.muted}>
                  by {p.author || 'Anonymous'} · {p.ago} · {p.croc} Croc, {p.nots} Not
                </p>
                {p.reports > 0 && (
                  <p className={styles.reasons}>
                    <strong>
                      {p.reports} report{p.reports === 1 ? '' : 's'}:
                    </strong>{' '}
                    {(Object.entries(p.reasons) as [ReportReason, number][])
                      .sort((a, b) => b[1] - a[1])
                      .map(([reason, n]) => `${REPORT_REASONS[reason]} (${n})`)
                      .join(', ')}
                  </p>
                )}
              </div>
              <AdminActions id={p.id} hidden={p.hidden} reports={p.reports} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SignOut() {
  return (
    <form action="/auth/signout" method="post">
      <button type="submit" className={styles.signOut}>
        Sign out
      </button>
    </form>
  );
}
