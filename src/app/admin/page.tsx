import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { adminState } from '@/lib/admin';
import { REPORT_REASONS, type ReportReason } from '@/lib/config';
import { countPending, getAdminPhoto, listAdminPhotos, type AdminPhoto, type AdminTab } from '@/lib/photos';
import { shotIdFrom } from '@/lib/shot-id';
import { AdminActions } from './AdminActions';
import { SignInForm } from './SignInForm';
import styles from './admin.module.css';

export const metadata: Metadata = { title: 'Moderation', robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ tab?: string; error?: string; find?: string }> };

const TABS: { tab: AdminTab; label: string }[] = [
  { tab: 'pending', label: 'Pending' },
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

  const find = params.find?.trim() ?? '';
  const tab: AdminTab = TABS.some((t) => t.tab === params.tab) ? (params.tab as AdminTab) : 'pending';
  const findId = find ? shotIdFrom(find) : null;
  const [pending, photos] = await Promise.all([
    countPending(),
    find ? (findId ? getAdminPhoto(findId).then((p) => (p ? [p] : [])) : Promise.resolve([])) : listAdminPhotos(tab),
  ]);

  return (
    <>
      <div className={styles.bar}>
        <nav aria-label="Moderation" className={styles.tabs}>
          {TABS.map((t) => {
            const current = !find && t.tab === tab;
            return (
              <Link
                key={t.tab}
                href={`/admin?tab=${t.tab}`}
                className={`${styles.tab} ${current ? `glass ${styles.tabCurrent}` : ''}`}
                aria-current={current ? 'page' : undefined}
              >
                {t.label}
                {t.tab === 'pending' && pending > 0 && (
                  <span className={styles.count} aria-label={`, ${pending} waiting`}>
                    {pending}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className={styles.who}>
          <span>{state.email}</span>
          <SignOut />
        </div>
      </div>

      <form action="/admin" method="get" className={styles.find} role="search">
        <label htmlFor="find" className="visually-hidden">
          Find a shot
        </label>
        <input
          id="find"
          name="find"
          type="search"
          defaultValue={find}
          placeholder="Find a shot: paste its link"
          className={styles.input}
          autoComplete="off"
        />
        <button type="submit" className={styles.action}>
          Find
        </button>
      </form>

      {find ? (
        photos.length === 0 ? (
          <p className="page-lede">
            {findId ? 'No shot with that link. It may have been deleted already.' : 'That doesn’t look like a link to a shot.'}
          </p>
        ) : (
          <PhotoList photos={photos} />
        )
      ) : tab === 'pending' ? (
        photos.length === 0 ? (
          <p className="page-lede">Nothing waiting. All caught up.</p>
        ) : (
          <ul className={styles.grid}>
            {photos.map((p) => (
              <PendingCard key={p.id} photo={p} />
            ))}
          </ul>
        )
      ) : photos.length === 0 ? (
        <p className="page-lede">
          {tab === 'reported' ? 'No reports. All quiet.' : tab === 'hidden' ? 'Nothing is hidden.' : 'No shots yet.'}
        </p>
      ) : (
        <PhotoList photos={photos} />
      )}
    </>
  );
}

/** "No Crocs in this photo (2), Spam (1)" */
function reasonsText(p: AdminPhoto) {
  return (Object.entries(p.reasons) as [ReportReason, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([reason, n]) => `${REPORT_REASONS[reason]} (${n})`)
    .join(', ');
}

/** Why a shot is in the Pending tab. */
function pendingTag(p: AdminPhoto) {
  if (p.reasons.no_permission) return 'Takedown request';
  if (p.reports > 0) return `${p.reports} report${p.reports === 1 ? '' : 's'}`;
  return 'New upload';
}

function PendingCard({ photo: p }: { photo: AdminPhoto }) {
  return (
    <li className={styles.card}>
      <a href={p.url} className={styles.cardThumb} target="_blank" rel="noreferrer" title="Open full size">
        <Image src={p.url} alt={p.caption || 'Pending shot'} fill sizes="(max-width: 720px) 50vw, 280px" className={styles.cardImage} />
        <span className={styles.cardTag}>{pendingTag(p)}</span>
      </a>
      <div className={styles.info}>
        <p className={styles.cardCaption}>{p.caption || <span className={styles.muted}>No caption</span>}</p>
        <p className={styles.muted}>
          by {p.author || 'Anonymous'} · {p.ago}
        </p>
        {p.reports > 0 && <p className={styles.reasons}>{reasonsText(p)}</p>}
      </div>
      <AdminActions id={p.id} hidden={p.hidden} reports={p.reports} needsReview />
    </li>
  );
}

function PhotoList({ photos }: { photos: AdminPhoto[] }) {
  return (
    <ul className={styles.list}>
      {photos.map((p) => (
        <li key={p.id} className={styles.row}>
          <Link href={p.hidden ? p.url : `/p/${p.id}`} className={styles.thumb} target="_blank" rel="noreferrer">
            <Image src={p.url} alt="" fill sizes="112px" className={styles.thumbImage} />
          </Link>
          <div className={styles.info}>
            <p className={styles.caption}>
              {p.caption || <span className={styles.muted}>No caption</span>}
              {p.needsReview ? (
                <span className={styles.badge}>Pending</span>
              ) : (
                p.hidden && <span className={styles.badge}>Hidden</span>
              )}
            </p>
            <p className={styles.muted}>
              by {p.author || 'Anonymous'} · {p.ago} · {p.croc} Croc, {p.nots} Not
            </p>
            {p.reports > 0 && (
              <p className={styles.reasons}>
                <strong>
                  {p.reports} report{p.reports === 1 ? '' : 's'}:
                </strong>{' '}
                {reasonsText(p)}
              </p>
            )}
          </div>
          <AdminActions id={p.id} hidden={p.hidden} reports={p.reports} needsReview={p.needsReview} />
        </li>
      ))}
    </ul>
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
