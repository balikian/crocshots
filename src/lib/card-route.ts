import 'server-only';
import { getVisiblePhoto } from '@/lib/photos';
import { renderCard, type CardKind } from '@/lib/share-card';

/** A GET handler that serves one share card, or 404 for a hidden or missing shot. */
export function cardRoute(kind: CardKind) {
  return async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const photo = await getVisiblePhoto(id);
    if (!photo) return new Response('Not found', { status: 404 });
    try {
      return await renderCard(photo, kind);
    } catch (error) {
      console.error('share card', kind, id, error);
      return new Response('Could not make the image', { status: 500 });
    }
  };
}
