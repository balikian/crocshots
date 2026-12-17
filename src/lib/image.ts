import sharp from 'sharp';
import { UPLOAD_MAX_BYTES, UPLOAD_MAX_SIDE, UPLOAD_MIN_SIDE } from '@/lib/config';

export class ImageRejected extends Error {}

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif']);

/**
 * Decode an uploaded image and re-encode it as a clean WebP.
 *
 * - Applies the EXIF orientation first (.rotate()), so the stored pixels are
 *   upright without needing the tag.
 * - Sharp writes no metadata unless asked (no withMetadata/keepExif), so EXIF,
 *   GPS, XMP, IPTC and ICC data are all dropped.
 * - WebP is about a quarter smaller than JPEG at the same visual quality, and
 *   every current browser shows it.
 * - Enforces 100–4096 px per side and a 4 MB final size.
 */
export async function sanitizeImage(input: Buffer) {
  const meta = await sharp(input, { limitInputPixels: 50_000_000 })
    .metadata()
    .catch(() => {
      throw new ImageRejected("That file isn't a photo we can read.");
    });
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) {
    throw new ImageRejected('Use a JPEG, PNG, WebP or HEIC photo.');
  }
  // Cheap check before decoding. Rotation only swaps the sides, so the same
  // bounds apply; the encoded result is checked again below.
  if (!inBounds(meta.width) || !inBounds(meta.height)) throw sizeError();

  // Lower the quality first. If that isn't enough (very grainy photos, which
  // WebP handles worse than JPEG), also shrink the image a step at a time.
  let quality = 80;
  let scale = 1;
  for (;;) {
    let pipeline = sharp(input, { limitInputPixels: 50_000_000 }).rotate();
    if (scale < 1) {
      // Fitting inside a square keeps the shape, however the photo is turned.
      const side = Math.round(Math.max(meta.width!, meta.height!) * scale);
      pipeline = pipeline.resize(side, side, { fit: 'inside' });
    }
    const { data, info } = await pipeline
      .flatten({ background: '#ffffff' })
      .webp({ quality, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    const { width, height } = info;
    if (!inBounds(width) || !inBounds(height)) {
      throw scale < 1 ? new ImageRejected('That photo is too large. Try a smaller one.') : sizeError();
    }
    if (data.length < UPLOAD_MAX_BYTES) return { data, width, height };
    if (quality > 56) quality -= 8;
    else scale *= 0.8;
  }
}

function inBounds(side: number | undefined) {
  return !!side && side >= UPLOAD_MIN_SIDE && side <= UPLOAD_MAX_SIDE;
}

function sizeError() {
  return new ImageRejected(
    `Each side of the photo must be between ${UPLOAD_MIN_SIDE} and ${UPLOAD_MAX_SIDE} pixels.`,
  );
}
