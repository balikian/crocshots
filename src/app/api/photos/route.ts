import type { NextRequest } from 'next/server';
import { json, jsonError } from '@/lib/api';
import { listPhotos } from '@/lib/photos';

/** GET /api/photos?kind=top|fresh&offset=N: one page of a grid. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const kind = params.get('kind');
  const offset = Number(params.get('offset') ?? 0);
  if ((kind !== 'top' && kind !== 'fresh') || !Number.isInteger(offset) || offset < 0 || offset > 100_000) {
    return jsonError(400, 'Bad request.');
  }
  return json(await listPhotos(kind, offset));
}
