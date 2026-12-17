import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';

/**
 * Crocshots's tables live in their own schema, because the Supabase project is
 * shared with another app that has its own tables in `public`.
 */
export const DB_SCHEMA = 'crocshots';

type ServiceClient = SupabaseClient<any, typeof DB_SCHEMA>; // eslint-disable-line @typescript-eslint/no-explicit-any

let client: ServiceClient | undefined;

/** Server-only client with the service role key. Bypasses RLS. */
export function serviceClient(): ServiceClient {
  client ??= createClient(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: DB_SCHEMA },
  });
  return client;
}

/** Bucket names are shared across the whole project, so it's named after the app. */
export const PHOTO_BUCKET = 'crocshots';

/** Photos are stored as WebP (see src/lib/image.ts). */
export const PHOTO_CONTENT_TYPE = 'image/webp';

export function photoPath(id: string) {
  return `${id}.webp`;
}

export function photoUrl(id: string) {
  return `${env.supabaseUrl}/storage/v1/object/public/${PHOTO_BUCKET}/${photoPath(id)}`;
}
