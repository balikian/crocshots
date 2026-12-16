import 'server-only';
import { RATE_LIMITS } from '@/lib/config';
import { serviceClient } from '@/lib/supabase/service';

export type RateLimitName = keyof typeof RATE_LIMITS;

/**
 * Count a hit for each key and return false if any of them is over the limit.
 * Counters live in Postgres (rate_hit), so they hold across serverless
 * instances.
 */
export async function rateLimit(name: RateLimitName, keys: string[]): Promise<boolean> {
  const [limit, windowSeconds] = RATE_LIMITS[name];
  const results = await Promise.all(
    keys.map(async (key) => {
      const { data, error } = await serviceClient().rpc('rate_hit', {
        p_bucket: `${name}:${key}`,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      if (error) throw new Error(`rate_hit failed: ${error.message}`);
      return data === true;
    }),
  );
  return results.every(Boolean);
}

export function tooManyRequests() {
  return Response.json(
    { error: 'Slow down a little and try again later.' },
    { status: 429, headers: { 'Retry-After': '600' } },
  );
}
