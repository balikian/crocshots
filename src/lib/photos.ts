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
  uploader: string;
};

const PUBLIC_COLUMNS = 'id, caption, author, width, height, created_at, croc, nots';
const ADMIN_COLUMNS = `${PUBLIC_COLUMNS}, reports, hidden`;

export function toPhoto(row: Omit<PhotoRow, 'reports' | 'hidden' | 'uploader'>): Photo {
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

/**
 * The next shot for this voter, skipping `exclude`. If only skipped shots are
 * left, they come round again. Returns null when the voter has judged every
 * shot they can.
 */
export async function nextPhotoFor(voterId: string, exclude: string[] = []): Promise<Photo | null> {
  const db = serviceClient();
  const pick = async (ex: string[]) => {
    const { data, error } = await db.rpc('next_photo', { p_voter_id: voterId, p_exclude: ex });
    if (error) fail('next_photo', error);
    const rows = (data ?? []) as PhotoRow[];
    return rows[0] ? toPhoto(rows[0]) : null;
  };
  const photo = await pick(exclude);
  if (photo || exclude.length === 0) return photo;
  return pick([]);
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

export type AdminTab = 'reported' | 'hidden' | 'recent';

export async function listAdminPhotos(tab: AdminTab): Promise<AdminPhoto[]> {
  const db = serviceClient();
  let query = db.from('photos').select(ADMIN_COLUMNS).limit(100);
  if (tab === 'reported') {
    query = query.gt('reports', 0).order('reports', { ascending: false }).order('created_at', { ascending: false });
  } else if (tab === 'hidden') {
    query = query.eq('hidden', true).order('created_at', { ascending: false });
  } else {
    query = query.order('created_at', { ascending: false });
  }
  const { data, error } = await query;
  if (error) fail('listAdminPhotos', error);
  const rows = (data ?? []) as Omit<PhotoRow, 'uploader'>[];

  const reasons = new Map<string, Partial<Record<ReportReason, number>>>();
  const ids = rows.filter((r) => r.reports > 0).map((r) => r.id);
  if (ids.length) {
    const { data: reportRows, error: reportError } = await db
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
    reasons: reasons.get(r.id) ?? {},
  }));
}
