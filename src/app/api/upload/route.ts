import { nanoid } from 'nanoid';
import { cleanText, isSameOrigin, json, jsonError } from '@/lib/api';
import { AUTHOR_MAX, CAPTION_MAX, UPLOAD_MAX_BYTES } from '@/lib/config';
import { ImageRejected, sanitizeImage } from '@/lib/image';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';
import { clientIp, ensureVoterId } from '@/lib/request';
import { PHOTO_BUCKET, PHOTO_CONTENT_TYPE, photoPath, photoUrl, serviceClient } from '@/lib/supabase/service';

// Room for the 4 MB photo plus the form fields.
const MAX_BODY = UPLOAD_MAX_BYTES + 64 * 1024;

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, 'Cross-site request refused.');
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) {
    return jsonError(413, 'That photo is too large. It must be under 4 MB.');
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(400, 'Upload failed. Try again.');
  }

  const file = form.get('photo');
  const caption = cleanText(form.get('caption'));
  const author = cleanText(form.get('author'));
  if (!(file instanceof File) || file.size === 0) return jsonError(400, 'Choose a photo.');
  if (file.size >= UPLOAD_MAX_BYTES) return jsonError(413, 'That photo is too large. It must be under 4 MB.');
  if (caption.length > CAPTION_MAX) return jsonError(400, `Keep the caption to ${CAPTION_MAX} characters.`);
  if (author.length > AUTHOR_MAX) return jsonError(400, `Keep the name to ${AUTHOR_MAX} characters.`);
  if (form.get('consent') !== 'yes') {
    return jsonError(400, 'Confirm that everyone in the photo is OK with it being posted.');
  }

  const [ip, voterId] = await Promise.all([clientIp(), ensureVoterId()]);
  if (!(await rateLimit('upload', [`ip:${ip}`, `voter:${voterId}`]))) return tooManyRequests();

  // Re-encode on the server: drops EXIF/GPS and every other kind of metadata.
  let image: Awaited<ReturnType<typeof sanitizeImage>>;
  try {
    image = await sanitizeImage(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof ImageRejected) return jsonError(400, e.message);
    throw e;
  }

  const db = serviceClient();
  const id = nanoid(12);
  const path = photoPath(id);

  const stored = await db.storage.from(PHOTO_BUCKET).upload(path, image.data, {
    contentType: PHOTO_CONTENT_TYPE,
    cacheControl: '31536000',
    upsert: false,
  });
  if (stored.error) {
    console.error('upload storage', stored.error);
    return jsonError(500, 'Upload failed. Try again.');
  }

  const inserted = await db.from('photos').insert({
    id,
    caption,
    author,
    width: image.width,
    height: image.height,
    uploader: voterId,
    // Every shot waits in the admin's Pending tab until it is approved.
    hidden: true,
    needs_review: true,
  });
  if (inserted.error) {
    console.error('upload insert', inserted.error);
    await db.storage.from(PHOTO_BUCKET).remove([path]);
    return jsonError(500, 'Upload failed. Try again.');
  }

  return json({ id, url: photoUrl(id) }, { status: 201 });
}
