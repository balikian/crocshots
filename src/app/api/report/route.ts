import { isSameOrigin, json, jsonError, PHOTO_ID_RE, readJson } from '@/lib/api';
import { isReportReason } from '@/lib/config';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { clientIp, ensureVoterId } from '@/lib/request';
import { serviceClient } from '@/lib/supabase/service';

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, 'Cross-site request refused.');
  const body = await readJson(request);
  const photoId = body?.photoId;
  const reason = body?.reason;
  if (typeof photoId !== 'string' || !PHOTO_ID_RE.test(photoId) || !isReportReason(reason)) {
    return jsonError(400, 'Bad report.');
  }

  const [ip, voterId] = await Promise.all([clientIp(), ensureVoterId()]);
  if (!(await rateLimit('report', [ip]))) return tooManyRequests();

  const { data, error } = await serviceClient().rpc('report_photo', {
    p_photo_id: photoId,
    p_voter_id: voterId,
    p_reason: reason,
  });
  if (error) {
    if (error.message.includes('photo_not_found')) return jsonError(404, 'That shot is gone.');
    console.error('report_photo', error);
    return jsonError(500, 'The report didn’t go through. Try again.');
  }
  const result = data as { counted: boolean; hidden: boolean };
  return json({ ok: true, hidden: result.hidden });
}
