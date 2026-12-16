import sharp from 'sharp';
import { UPLOAD_MAX_BYTES, UPLOAD_MAX_SIDE, UPLOAD_MIN_SIDE } from '@/lib/config';

export class ImageRejected extends Error {}

const ACCEPTED_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif']);

/**
 * Decode an uploaded image and re-encode it as a clean JPEG.
 *
 * - Applies the EXIF orientation first (.rotate()), so the stored pixels are
 *   upright without needing the tag.
 * - Sharp writes no metadata unless asked (no withMetadata/keepExif), so EXIF,
 *   GPS, XMP, IPTC and ICC data are all dropped.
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

  let quality = 86;
  for (;;) {
    const { data, info } = await sharp(input, { limitInputPixels: 50_000_000 })
      .rotate()
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });

    const { width, height } = info;
    if (!inBounds(width) || !inBounds(height)) throw sizeError();
    if (data.length < UPLOAD_MAX_BYTES) return { data, width, height };
    if (quality <= 50) throw new ImageRejected('That photo is too large. Try a smaller one.');
    quality -= 8;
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
