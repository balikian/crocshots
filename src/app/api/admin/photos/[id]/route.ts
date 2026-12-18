import { isSameOrigin, json, jsonError, PHOTO_ID_RE, readJson } from '@/lib/api';
import { isAdmin } from '@/lib/admin';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';
import { PHOTO_BUCKET, photoPath, serviceClient } from '@/lib/supabase/service';

const ACTIONS = ['hide', 'unhide', 'approve', 'delete'] as const;
type Action = (typeof ACTIONS)[number];

/**
 * POST /api/admin/photos/[id] { action: hide | unhide | approve | delete }
 * approve: clears reports, leaves the Pending tab and shows the shot.
 * delete: also used for "Deny" in the Pending tab.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return jsonError(403, 'Cross-site request refused.');
  if (!(await isAdmin())) return jsonError(401, 'Sign in as an admin.');
  if (!(await rateLimit('admin', [await clientIp()]))) return tooManyRequests();

  const { id } = await ctx.params;
  const action = (await readJson(request))?.action as Action;
  if (!PHOTO_ID_RE.test(id) || !ACTIONS.includes(action)) return jsonError(400, 'Bad request.');

  const db = serviceClient();
  let error: { message: string } | null = null;

  switch (action) {
    case 'hide':
    case 'unhide':
      // Either way the admin has looked at it, so it leaves the Pending tab.
      ({ error } = await db.from('photos').update({ hidden: action === 'hide', needs_review: false }).eq('id', id));
      break;
    case 'approve':
      ({ error } = await db.rpc('approve_photo', { p_photo_id: id }));
      break;
    case 'delete': {
      // Rows first (votes and reports cascade), then the file.
      ({ error } = await db.from('photos').delete().eq('id', id));
      if (!error) {
        const removed = await db.storage.from(PHOTO_BUCKET).remove([photoPath(id)]);
        error = removed.error;
      }
      break;
    }
  }

  if (error) {
    console.error(`admin ${action}`, error);
    return jsonError(500, `Couldn't ${action} that shot.`);
  }
  return json({ ok: true });
}
