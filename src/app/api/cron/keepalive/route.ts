import { timingSafeEqual } from 'node:crypto';
import { json, jsonError } from '@/lib/api';
import { serviceClient } from '@/lib/supabase/service';

/**
 * GET /api/cron/keepalive: one small database read a day, run by Vercel Cron
 * (see vercel.json), so a Supabase free-plan project never goes a week without
 * activity and gets paused. Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return jsonError(503, 'CRON_SECRET is not set');

  const given = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return jsonError(401, 'Unauthorized');
  }

  const { error } = await serviceClient().from('photos').select('id').limit(1);
  if (error) return jsonError(500, 'Database check failed');
  return json({ ok: true });
}
