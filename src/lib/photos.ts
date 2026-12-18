import 'server-only';
import { HALL_OF_FAME_MIN_VOTES, PAGE_SIZE, type ReportReason } from '@/lib/config';
import { timeAgo, type VoteValue } from '@/lib/format';
import { photoUrl, serviceClient } from '@/lib/supabase/service';

/** What the browser may see about a photo. Never includes `uploader`. */
export type Photo = {
  id: string;
  caption: string;
  author: string;
  width: number;
  height: number;
  createdAt: string;
  ago: string;
  croc: number;
  nots: number;
  url: string;
};

export type AdminPhoto = Photo & {
  reports: number;
  hidden: boolean;
  /** Waiting in the Pending tab (always hidden too). */
  needsReview: boolean;
  reasons: Partial<Record<ReportReason, number>>;
};

/** The voter's relationship to one photo, worked out on the server. */
export type Viewer = { yourVote: VoteValue | null; isOwn: boolean };

type PhotoRow = {
  id: string;
  caption: string;
  author: string;
  width: number;
  height: number;
  created_at: string;
  croc: number;
  nots: number;
  reports: number;
  hidden: boolean;
  needs_review: boolean;
  uploader: string;
};

const PUBLIC_COLUMNS = 'id, caption, author, width, height, created_at, croc, nots';
const ADMIN_COLUMNS = `${PUBLIC_COLUMNS}, reports, hidden, needs_review`;

export function toPhoto(row: Omit<PhotoRow, 'reports' | 'hidden' | 'needs_review' | 'uploader'>): Photo {
  return {
    id: row.id,
    caption: row.caption,
    author: row.author,
    width: row.width,
    height: row.height,
    createdAt: row.created_at,
    ago: timeAgo(row.created_at),
    croc: row.croc,
    nots: row.nots,
    url: photoUrl(row.id),
  };
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`${what}: ${error.message}`);
}

/** A visible photo by id, or null if it is missing or hidden. */
export async function getVisiblePhoto(id: string): Promise<Photo | null> {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return null;
  const { data, error } = await serviceClient()
    .from('photos')
    .select(PUBLIC_COLUMNS)
    .eq('id', id)
    .eq('hidden', false)
    .maybeSingle();
  if (error) fail('getVisiblePhoto', error);
  return data ? toPhoto(data) : null;
}

/**
 * The shot for /p/[id]: any visible shot, or the viewer's own shot while it
 * waits for approval (`pending`). Null for everyone else.
 */
export async function getShotForViewer(
  id: string,
  voterId: string | null,
): Promise<{ photo: Photo; pending: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return null;
  const { data, error } = await serviceClient()
    .from('photos')
    .select(`${PUBLIC_COLUMNS}, hidden, needs_review, uploader`)
    .eq('id', id)
    .maybeSingle();
  if (error) fail('getShotForViewer', error);
  if (!data) return null;
  if (!data.hidden) return { photo: toPhoto(data), pending: false };
  if (data.needs_review && voterId && data.uploader === voterId) return { photo: toPhoto(data), pending: true };
  return null;
}

export async function getViewer(photoId: string, voterId: string | null): Promise<Viewer> {
  if (!voterId) return { yourVote: null, isOwn: false };
  const db = serviceClient();
  const [vote, own] = await Promise.all([
    db.from('votes').select('value').eq('photo_id', photoId).eq('voter_id', voterId).maybeSingle(),
    db.from('photos').select('id').eq('id', photoId).eq('uploader', voterId).maybeSingle(),
  ]);
  if (vote.error) fail('getViewer', vote.error);
  if (own.error) fail('getViewer', own.error);
  return {
    yourVote: vote.data ? (vote.data.value === 1 ? 'croc' : 'not') : null,
    isOwn: !!own.data,
  };
}

export type NextShot = {
  photo: Photo | null;
  viewer: Viewer;
  /** True when the voter has judged every shot and this one is a rerun. */
  seenAll: boolean;
};

/**
 * The next shot for this voter, skipping `exclude`. Shots they can still vote
 * on come first; if only skipped ones are left, those come round again. Once
 * they have voted on (or uploaded) every shot, any visible shot is picked at
 * random, so the page always has a photo. `photo` is null only when the site
 * has no visible shots at all.
 */
export async function nextPhotoFor(voterId: string, exclude: string[] = []): Promise<NextShot> {
  const db = serviceClient();
  const pick = async (ex: string[]) => {
    const { data, error } = await db.rpc('next_photo', { p_voter_id: voterId, p_exclude: ex });
    if (error) fail('next_photo', error);
    const rows = (data ?? []) as PhotoRow[];
    return rows[0] ? toPhoto(rows[0]) : null;
  };
  const fresh = (await pick(exclude)) ?? (exclude.length ? await pick([]) : null);
  if (fresh) return { photo: fresh, viewer: { yourVote: null, isOwn: false }, seenAll: false };

  // Nothing left to vote on: show a random shot, avoiding the one just seen.
  const photo = (await randomVisiblePhoto(exclude)) ?? (exclude.length ? await randomVisiblePhoto([]) : null);
  if (!photo) return { photo: null, viewer: { yourVote: null, isOwn: false }, seenAll: false };
  return { photo, viewer: await getViewer(photo.id, voterId || null), seenAll: true };
}

/** Any visible photo, picked at random, leaving out `exclude`. */
async function randomVisiblePhoto(exclude: string[]): Promise<Photo | null> {
  const db = serviceClient();
  // Ids are checked here too, since they go into the filter string.
  const ex = exclude.filter((id) => /^[A-Za-z0-9_-]{12}$/.test(id));
  const notIn = `(${ex.join(',')})`;

  let counted = db.from('photos').select('id', { count: 'exact', head: true }).eq('hidden', false);
  if (ex.length) counted = counted.not('id', 'in', notIn);
  const { count, error } = await counted;
  if (error) fail('randomVisiblePhoto', error);
  if (!count) return null;

  const offset = Math.floor(Math.random() * count);
  let query = db.from('photos').select(PUBLIC_COLUMNS).eq('hidden', false).order('id').range(offset, offset);
  if (ex.length) query = query.not('id', 'in', notIn);
  const { data, error: pickError } = await query;
  if (pickError) fail('randomVisiblePhoto', pickError);
  return data?.[0] ? toPhoto(data[0]) : null;
}

export type GridKind = 'top' | 'fresh';

export async function listPhotos(kind: GridKind, offset = 0) {
  let query = serviceClient()
    .from('photos')
    .select(PUBLIC_COLUMNS)
    .eq('hidden', false)
    .range(offset, offset + PAGE_SIZE); // one extra row tells us if there's more

  if (kind === 'top') {
    query = query
      .gte('votes_total', HALL_OF_FAME_MIN_VOTES)
      .order('score', { ascending: false })
      .order('created_at', { ascending: false });
  } else {
    query = query.order('created_at', { ascending: false });
  }
  const { data, error } = await query;
  if (error) fail('listPhotos', error);
  const rows = data ?? [];
  return {
    photos: rows.slice(0, PAGE_SIZE).map(toPhoto),
    hasMore: rows.length > PAGE_SIZE,
  };
}

export type AdminTab = 'pending' | 'reported' | 'hidden' | 'recent';

type AdminRow = Omit<PhotoRow, 'uploader'>;

export async function listAdminPhotos(tab: AdminTab): Promise<AdminPhoto[]> {
  let query = serviceClient().from('photos').select(ADMIN_COLUMNS).limit(100);
  if (tab === 'pending') {
    // Takedown requests and reported shots first, then uploads oldest first.
    query = query.eq('needs_review', true).order('reports', { ascending: false }).order('created_at', { ascending: true });
  } else if (tab === 'reported') {
    query = query.gt('reports', 0).order('reports', { ascending: false }).order('created_at', { ascending: false });
  } else if (tab === 'hidden') {
    query = query.eq('hidden', true).eq('needs_review', false).order('created_at', { ascending: false });
  } else {
    query = query.order('created_at', { ascending: false });
  }
  const { data, error } = await query;
  if (error) fail('listAdminPhotos', error);
  return withReasons((data ?? []) as AdminRow[]);
}

/** One shot by id for the admin's "Find a shot" box, whatever its state. */
export async function getAdminPhoto(id: string): Promise<AdminPhoto | null> {
  if (!/^[A-Za-z0-9_-]{12}$/.test(id)) return null;
  const { data, error } = await serviceClient().from('photos').select(ADMIN_COLUMNS).eq('id', id).maybeSingle();
  if (error) fail('getAdminPhoto', error);
  return data ? (await withReasons([data as AdminRow]))[0] : null;
}

/** How many shots wait in the Pending tab. */
export async function countPending(): Promise<number> {
  const { count, error } = await serviceClient()
    .from('photos')
    .select('id', { count: 'exact', head: true })
    .eq('needs_review', true);
  if (error) fail('countPending', error);
  return count ?? 0;
}

/** Adds the count of each report reason to admin rows. */
async function withReasons(rows: AdminRow[]): Promise<AdminPhoto[]> {
  const reasons = new Map<string, Partial<Record<ReportReason, number>>>();
  const ids = rows.filter((r) => r.reports > 0).map((r) => r.id);
  if (ids.length) {
    const { data: reportRows, error: reportError } = await serviceClient()
      .from('reports')
      .select('photo_id, reason')
      .in('photo_id', ids);
    if (reportError) fail('listAdminPhotos reports', reportError);
    for (const r of reportRows ?? []) {
      const counts = reasons.get(r.photo_id) ?? {};
      counts[r.reason as ReportReason] = (counts[r.reason as ReportReason] ?? 0) + 1;
      reasons.set(r.photo_id, counts);
    }
  }
  return rows.map((r) => ({
    ...toPhoto(r),
    reports: r.reports,
    hidden: r.hidden,
    needsReview: r.needs_review,
    reasons: reasons.get(r.id) ?? {},
  }));
}
