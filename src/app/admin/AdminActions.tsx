'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import styles from './admin.module.css';

type Action = 'hide' | 'unhide' | 'approve' | 'delete';

type Props = {
  id: string;
  hidden: boolean;
  reports: number;
  /** Waiting in the Pending tab: offer Approve and Deny only. */
  needsReview: boolean;
};

export function AdminActions({ id, hidden, reports, needsReview }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function run(action: Action, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(action);
    setError(null);
    try {
      const res = await fetch(`/api/admin/photos/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? 'That didn’t work.');
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError('That didn’t work.');
    } finally {
      setBusy(null);
    }
  }

  const errorNote = error && (
    <span className={styles.actionError} role="alert">
      {error}
    </span>
  );

  if (needsReview) {
    return (
      <div className={styles.reviewActions}>
        <button type="button" className={`${styles.action} ${styles.approve}`} onClick={() => run('approve')} disabled={!!busy}>
          {busy === 'approve' ? 'Approving…' : 'Approve'}
        </button>
        <button
          type="button"
          className={styles.action}
          onClick={() => run('delete', 'Deny this shot? It is deleted for good.')}
          disabled={!!busy}
        >
          {busy === 'delete' ? 'Denying…' : 'Deny'}
        </button>
        {errorNote}
      </div>
    );
  }

  return (
    <div className={styles.actions}>
      {hidden ? (
        <button type="button" className={styles.action} onClick={() => run('unhide')} disabled={!!busy}>
          Unhide
        </button>
      ) : (
        <button type="button" className={styles.action} onClick={() => run('hide')} disabled={!!busy}>
          Hide
        </button>
      )}
      {reports > 0 && !hidden && (
        <button type="button" className={styles.action} onClick={() => run('approve')} disabled={!!busy}>
          Clear reports
        </button>
      )}
      <button
        type="button"
        className={`${styles.action} ${styles.danger}`}
        onClick={() => run('delete', 'Delete this shot for good? Its votes and reports go too.')}
        disabled={!!busy}
      >
        Delete
      </button>
      {errorNote}
    </div>
  );
}
