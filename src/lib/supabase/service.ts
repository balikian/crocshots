import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

let client: SupabaseClient | undefined;

/** Server-only client with the service role key. Bypasses RLS. */
export function serviceClient(): SupabaseClient {
  client ??= createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export const PHOTO_BUCKET = 'photos';

export function photoPath(id: string) {
  return `${id}.jpg`;
}

export function photoUrl(id: string) {
  return `${env.supabaseUrl}/storage/v1/object/public/${PHOTO_BUCKET}/${photoPath(id)}`;
}
