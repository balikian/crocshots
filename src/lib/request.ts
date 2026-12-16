import 'server-only';
import { cookies, headers } from 'next/headers';
import { isVoterId, newVoterId, VOTER_COOKIE, voterCookieOptions } from '@/lib/voter';

/**
 * The visitor's IP. On Vercel, x-real-ip and the first x-forwarded-for entry
 * are set by the platform, not by the client.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (
    h.get('x-real-ip')?.trim() ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

/** The voter id from the cookie the proxy sets, or null if it is missing. */
export async function readVoterId(): Promise<string | null> {
  const value = (await cookies()).get(VOTER_COOKIE)?.value;
  return isVoterId(value) ? value : null;
}

/**
 * For route handlers: the voter id, issuing a new cookie if the proxy didn't
 * (for example a client that drops cookies).
 */
export async function ensureVoterId(): Promise<string> {
  const existing = await readVoterId();
  if (existing) return existing;
  const id = newVoterId();
  (await cookies()).set(VOTER_COOKIE, id, voterCookieOptions);
  return id;
}
