// Browser-side photo prep. Vercel rejects request bodies over ~4.5 MB, and phone
// photos are often bigger, so the photo is redrawn on a canvas (longest side at
// most 1600 px) and re-encoded as JPEG before upload. Re-encoding also drops
// EXIF/GPS, though the server strips it again regardless.

import { UPLOAD_MAX_BYTES, UPLOAD_MIN_SIDE, UPLOAD_TARGET_SIDE } from '@/lib/config';

export class PrepareError extends Error {}

/** Part of the upright photo to keep, in percent of its width and height (0–100). */
export type CropArea = { x: number; y: number; width: number; height: number };

/** The crop as a pixel rectangle inside a width×height photo, kept within its edges. */
export function cropRect(width: number, height: number, crop?: CropArea) {
  if (!crop) return { sx: 0, sy: 0, sw: width, sh: height };
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  const sx = Math.round((width * clamp(crop.x)) / 100);
  const sy = Math.round((height * clamp(crop.y)) / 100);
  const sw = Math.min(width - sx, Math.round((width * clamp(crop.width)) / 100));
  const sh = Math.min(height - sy, Math.round((height * clamp(crop.height)) / 100));
  return { sx, sy, sw, sh };
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // fall through to <img>, which some browsers decode more formats with
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } catch {
    throw new PrepareError(
      file.type.includes('heic') || file.type.includes('heif') || /\.hei[cf]$/i.test(file.name)
        ? 'This browser can’t open HEIC photos. Try Safari, or save the photo as a JPEG first.'
        : 'That file isn’t a photo we can read. Use a JPEG, PNG, WebP or HEIC photo.',
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new PrepareError('Couldn’t process that photo.'))), 'image/jpeg', quality),
  );
}

/**
 * Prepare a photo for upload, optionally cropped first. The crop is cut from
 * the full-resolution original, then scaled down, so a tight crop stays sharp.
 */
export async function preparePhoto(
  file: File,
  crop?: CropArea,
): Promise<{ blob: Blob; width: number; height: number }> {
  const image = await decode(file);
  try {
    if (image.width < UPLOAD_MIN_SIDE || image.height < UPLOAD_MIN_SIDE) {
      throw new PrepareError(`That photo is too small. Each side must be at least ${UPLOAD_MIN_SIDE} pixels.`);
    }
    const { sx, sy, sw, sh } = cropRect(image.width, image.height, crop);
    if (sw < UPLOAD_MIN_SIDE || sh < UPLOAD_MIN_SIDE) {
      throw new PrepareError(`That crop is too small. Each side must be at least ${UPLOAD_MIN_SIDE} pixels of the photo.`);
    }

    const scale = Math.min(1, UPLOAD_TARGET_SIDE / Math.max(sw, sh));
    const width = Math.max(UPLOAD_MIN_SIDE, Math.round(sw * scale));
    const height = Math.max(UPLOAD_MIN_SIDE, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PrepareError('Couldn’t process that photo.');
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background, as on the server
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.source, sx, sy, sw, sh, 0, 0, width, height);

    for (let quality = 0.86; quality >= 0.4; quality -= 0.08) {
      const blob = await toBlob(canvas, quality);
      if (blob.size < UPLOAD_MAX_BYTES) return { blob, width, height };
    }
    throw new PrepareError('That photo is too large, even after shrinking it.');
  } finally {
    image.close?.();
  }
}
