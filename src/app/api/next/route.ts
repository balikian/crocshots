import type { NextRequest } from 'next/server';
import { json, PHOTO_ID_RE } from '@/lib/api';
import { nextPhotoFor } from '@/lib/photos';
import { ensureVoterId } from '@/lib/request';

/** GET /api/next?exclude=id,id: the next shot for this voter, or null. */
export async function GET(request: NextRequest) {
  const voterId = await ensureVoterId();
  const exclude = (request.nextUrl.searchParams.get('exclude') ?? '')
    .split(',')
    .filter((id) => PHOTO_ID_RE.test(id))
    .slice(0, 100);
  const photo = await nextPhotoFor(voterId, exclude);
  return json({ photo });
}
