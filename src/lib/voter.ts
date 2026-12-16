// Anonymous voter identity: a random id in an httpOnly cookie, issued by
// src/proxy.ts on the first request and kept for a year.

import { nanoid } from 'nanoid';

export const VOTER_COOKIE = 'cs_voter';
export const VOTER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const VOTER_RE = /^[A-Za-z0-9_-]{21}$/;

export function newVoterId() {
  return nanoid(21);
}

export function isVoterId(value: string | undefined | null): value is string {
  return !!value && VOTER_RE.test(value);
}

export const voterCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: VOTER_COOKIE_MAX_AGE,
} as const;
