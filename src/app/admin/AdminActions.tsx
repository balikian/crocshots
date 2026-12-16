'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import styles from './admin.module.css';

type Action = 'hide' | 'unhide' | 'approve' | 'delete';

export function AdminActions({ id, hidden, reports }: { id: string; hidden: boolean; reports: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  async function run(action: Action) {
    if (action === 'delete' && !confirm('Delete this shot for good? Its votes and reports go too.')) return;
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
      {(reports > 0 || hidden) && (
        <button type="button" className={styles.action} onClick={() => run('approve')} disabled={!!busy}>
          Approve
        </button>
      )}
      <button type="button" className={`${styles.action} ${styles.danger}`} onClick={() => run('delete')} disabled={!!busy}>
        Delete
      </button>
      {error && (
        <span className={styles.actionError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
