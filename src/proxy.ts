import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isVoterId, newVoterId, VOTER_COOKIE, voterCookieOptions } from '@/lib/voter';

type CookieToSet = { name: string; value: string; options?: Parameters<NextResponse['cookies']['set']>[2] };

/**
 * Runs before every page and API request:
 * 1. Issues the anonymous voter cookie on the first visit, and makes it
 *    visible to this same request so the first page render can use it.
 * 2. Refreshes the Supabase Auth session on admin routes.
 * 3. Returns a real 404 for /p/[id] when the photo is missing or hidden
 *    (except to its uploader while it waits for approval). With
 *    Cache Components the page shell starts streaming (status 200) before the
 *    page can check, so the check has to happen here.
 */
export async function proxy(request: NextRequest) {
  const outgoing: CookieToSet[] = [];
  const { pathname } = request.nextUrl;

  if (!isVoterId(request.cookies.get(VOTER_COOKIE)?.value)) {
    const id = newVoterId();
    request.cookies.set(VOTER_COOKIE, id);
    outgoing.push({ name: VOTER_COOKIE, value: id, options: voterCookieOptions });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  if (url && publishableKey && /^\/(admin|api\/admin|auth)(\/|$)/.test(pathname)) {
    const supabase = createServerClient(url, publishableKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const c of toSet) {
            request.cookies.set(c.name, c.value);
            outgoing.push(c);
          }
        },
      },
    });
    try {
      await supabase.auth.getUser();
    } catch (e) {
      console.error('proxy: session refresh failed', e);
    }
  }

  let response: NextResponse;
  const photoMatch = pathname.match(/^\/p\/([^/]+)\/?$/);
  const voterId = request.cookies.get(VOTER_COOKIE)?.value;
  if (photoMatch && url && !(await isVisiblePhoto(url, decodeURIComponent(photoMatch[1]), voterId))) {
    // A rewrite can't set its own status, but a path with no route is served
    // by app/not-found.tsx with a real 404.
    response = NextResponse.rewrite(new URL('/_shot-not-found', request.url));
  } else {
    response = NextResponse.next({ request });
  }

  for (const c of outgoing) response.cookies.set(c.name, c.value, c.options);
  return response;
}

/** Visible to everyone, or the viewer's own shot waiting for approval. */
async function isVisiblePhoto(url: string, id: string, voterId: string | undefined) {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return false;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return true; // let the page decide
  // Both ids are checked against strict patterns, so they are safe in the filter.
  const visible = isVoterId(voterId)
    ? `or=(hidden.is.false,and(needs_review.is.true,uploader.eq.${voterId}))`
    : 'hidden=is.false';
  try {
    const res = await fetch(
      `${url}/rest/v1/photos?select=id&id=eq.${id}&${visible}&limit=1`,
      {
        // New-style secret keys (sb_secret_…) go in apikey only; legacy JWT
        // service keys also need the Authorization header.
        // Accept-Profile picks the schema (DB_SCHEMA in src/lib/supabase/service.ts).
        // Without it the query reads `public.photos`, which is the other app's table.
        headers: {
          'Accept-Profile': 'crocshots',
          apikey: key,
          ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
        },
        cache: 'no-store',
      },
    );
    if (!res.ok) return true;
    const rows = (await res.json()) as unknown[];
    return rows.length > 0;
  } catch {
    return true;
  }
}

export const config = {
  matcher: [
    // Everything except static files, image optimization and files with an
    // extension (icons, robots.txt and so on).
    '/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)',
  ],
};
