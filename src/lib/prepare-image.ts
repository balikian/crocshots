// Browser-side photo prep. Vercel rejects request bodies over ~4.5 MB, and phone
// photos are often bigger, so the photo is redrawn on a canvas (longest side at
// most 1600 px) and re-encoded as JPEG before upload. Re-encoding also drops
// EXIF/GPS, though the server strips it again regardless.

import { UPLOAD_MAX_BYTES, UPLOAD_MIN_SIDE, UPLOAD_TARGET_SIDE } from '@/lib/config';

export class PrepareError extends Error {}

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

export async function preparePhoto(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const image = await decode(file);
  try {
    if (image.width < UPLOAD_MIN_SIDE || image.height < UPLOAD_MIN_SIDE) {
      throw new PrepareError(`That photo is too small. Each side must be at least ${UPLOAD_MIN_SIDE} pixels.`);
    }
    const scale = Math.min(1, UPLOAD_TARGET_SIDE / Math.max(image.width, image.height));
    const width = Math.max(UPLOAD_MIN_SIDE, Math.round(image.width * scale));
    const height = Math.max(UPLOAD_MIN_SIDE, Math.round(image.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PrepareError('Couldn’t process that photo.');
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background, as on the server
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.source, 0, 0, width, height);

    for (let quality = 0.86; quality >= 0.4; quality -= 0.08) {
      const blob = await toBlob(canvas, quality);
      if (blob.size < UPLOAD_MAX_BYTES) return { blob, width, height };
    }
    throw new PrepareError('That photo is too large, even after shrinking it.');
  } finally {
    image.close?.();
  }
}
