'use server';

import { headers } from 'next/headers';
import { isAdminEmail } from '@/lib/admin';
import { rateLimit } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';
import { authClient } from '@/lib/supabase/auth';

export type SignInState = { message: string } | null;

/**
 * Email a magic link, but only to allowlisted addresses. The reply is the same
 * either way, so the form doesn't reveal who the admins are.
 */
export async function sendMagicLink(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const reply = { message: 'If that address is an admin, a sign-in link is on its way. Check your email.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { message: 'Enter an email address.' };
  if (!(await rateLimit('admin', [await clientIp()]))) return { message: 'Too many tries. Wait a bit.' };
  if (!isAdminEmail(email)) return reply;

  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? (host?.startsWith('localhost') ? 'http' : 'https');

  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${proto}://${host}/auth/callback`, shouldCreateUser: false },
  });
  if (error) {
    console.error('signInWithOtp', error);
    return { message: 'Couldn’t send the link. Try again in a minute.' };
  }
  return reply;
}
