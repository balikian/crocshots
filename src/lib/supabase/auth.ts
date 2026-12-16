import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { env } from '@/lib/env';

/**
 * Supabase client bound to the request's auth cookies. Used only for admin
 * sign-in; it carries the publishable key, never the service key.
 */
export async function authClient() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // Called while rendering a Server Component, where cookies are
          // read-only. The proxy refreshes the session instead.
        }
      },
    },
  });
}
