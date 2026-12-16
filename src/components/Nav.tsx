import Link from 'next/link';
import { LogoMark } from './Logo';
import styles from './Nav.module.css';

export type NavPage = 'vote' | 'top' | 'fresh' | 'upload' | 'admin' | null;

const LINKS = [
  { page: 'vote', href: '/', label: 'Vote' },
  { page: 'top', href: '/top', label: 'Hall of Fame' },
  { page: 'fresh', href: '/fresh', label: 'Fresh' },
] as const;

/**
 * Site navigation: logo, Vote, Hall of Fame, Fresh, and Upload.
 * `overlay` lays it over a photo (transparent, on the top scrim); otherwise it
 * sits on the ink page background.
 */
export function Nav({ current, overlay = false }: { current: NavPage; overlay?: boolean }) {
  return (
    <header className={`${styles.header} ${overlay ? styles.overlay : styles.solid}`}>
      <Link href="/" className={styles.logo} aria-label="Crocshots, vote">
        <LogoMark width={40} />
        <span className={styles.wordmark}>crocshots</span>
      </Link>

      <nav aria-label="Main" className={styles.links}>
        {LINKS.map((l) => (
          <Link
            key={l.page}
            href={l.href}
            aria-current={current === l.page ? 'page' : undefined}
            className={`${styles.link} ${current === l.page ? `glass ${styles.current}` : ''}`}
          >
            {l.label}
          </Link>
        ))}
      </nav>

      <Link
        href="/upload"
        className={styles.upload}
        aria-current={current === 'upload' ? 'page' : undefined}
        aria-label="Upload a shot"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span className={styles.uploadLabel}>Upload</span>
      </Link>
    </header>
  );
}
