import { cardRoute } from '@/lib/card-route';

/** GET /p/[id]/card.jpg: the 1200×630 link-preview (Open Graph) card for a shot. */
export const GET = cardRoute('link');
