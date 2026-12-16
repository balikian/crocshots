import { isSameOrigin, json, jsonError, PHOTO_ID_RE, readJson } from '@/lib/api';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { clientIp, ensureVoterId } from '@/lib/request';
import { serviceClient } from '@/lib/supabase/service';

export type VoteResponse = {
  croc: number;
  nots: number;
  yourVote: 'croc' | 'not';
  counted: boolean;
};

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, 'Cross-site request refused.');
  const body = await readJson(request);
  const photoId = body?.photoId;
  const vote = body?.vote;
  if (typeof photoId !== 'string' || !PHOTO_ID_RE.test(photoId) || (vote !== 'croc' && vote !== 'not')) {
    return jsonError(400, 'Bad vote.');
  }

  const [ip, voterId] = await Promise.all([clientIp(), ensureVoterId()]);
  if (!(await rateLimit('vote', [ip]))) return tooManyRequests();

  const { data, error } = await serviceClient().rpc('cast_vote', {
    p_photo_id: photoId,
    p_voter_id: voterId,
    p_croc: vote === 'croc',
  });
  if (error) {
    if (error.message.includes('photo_not_found')) return jsonError(404, 'That shot is gone.');
    if (error.message.includes('own_photo')) return jsonError(403, "You can't vote on your own shot.");
    console.error('cast_vote', error);
    return jsonError(500, 'Your vote didn’t go through. Try again.');
  }

  const result = data as { croc: number; nots: number; value: number; counted: boolean };
  return json({
    croc: result.croc,
    nots: result.nots,
    yourVote: result.value === 1 ? 'croc' : 'not',
    counted: result.counted,
  } satisfies VoteResponse);
}
