import 'server-only';
import { env } from '@/lib/env';
import { authClient } from '@/lib/supabase/auth';

export function isAdminEmail(email: string | null | undefined) {
  return !!email && env.adminEmails.includes(email.trim().toLowerCase());
}

export type AdminState =
  | { kind: 'signed-out' }
  | { kind: 'not-admin'; email: string }
  | { kind: 'admin'; email: string };

/**
 * Who is signed in. getUser() checks the token with Supabase Auth instead of
 * trusting the cookie.
 */
export async function adminState(): Promise<AdminState> {
  const supabase = await authClient();
  const { data, error } = await supabase.auth.getUser();
  const email = data.user?.email;
  if (error || !email) return { kind: 'signed-out' };
  return isAdminEmail(email) ? { kind: 'admin', email } : { kind: 'not-admin', email };
}

export async function isAdmin() {
  return (await adminState()).kind === 'admin';
}
