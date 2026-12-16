import styles from './VoteScreen.module.css';

/** Shown in the prerendered shell while the photo streams in. */
export function VoteFallback() {
  return (
    <div className={styles.screen} aria-busy="true">
      <div className={styles.stage} />
      <div className={styles.scrimTop} aria-hidden="true" />
      <div className={styles.scrimBottom} aria-hidden="true" />
      <span className="visually-hidden">Loading a shot…</span>
    </div>
  );
}
