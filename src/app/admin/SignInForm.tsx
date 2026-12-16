'use client';

import { useActionState } from 'react';
import { sendMagicLink, type SignInState } from './actions';
import styles from './admin.module.css';

export function SignInForm({ linkError }: { linkError: boolean }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(sendMagicLink, null);
  return (
    <form action={action} className={styles.signIn}>
      <label htmlFor="admin-email" className={styles.signInLabel}>
        Email
      </label>
      <input id="admin-email" name="email" type="email" required autoComplete="email" className={styles.input} />
      <button type="submit" className="button-primary" disabled={pending}>
        {pending ? 'Sending…' : 'Email me a sign-in link'}
      </button>
      <p className={styles.signInNote} role="status">
        {state?.message ?? (linkError ? 'That link didn’t work or has expired. Ask for a new one.' : '')}
      </p>
    </form>
  );
}
