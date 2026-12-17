import exifr from 'exifr';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { ImageRejected, sanitizeImage } from '@/lib/image';
import { METADATA_CHUNKS, webpChunks } from './webp-chunks';

/** A JPEG that carries GPS coordinates, a camera model and an orientation tag. */
async function photoWithGps({ width = 800, height = 600, orientation = 1 } = {}) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 104, g: 180, b: 98 } },
  })
    .jpeg({ quality: 90 })
    .withExif({
      IFD0: { Make: 'TestCam', Model: 'Croc 3000' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '37/1 48/1 30/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '122/1 25/1 10/1',
      },
    })
    // sharp ignores Orientation inside withExif; it has to be set here.
    .withMetadata({ orientation })
    .toBuffer();
}

describe('sanitizeImage', () => {
  it('stores no EXIF or GPS data from a photo that had it', async () => {
    const input = await photoWithGps();

    // Precondition: the test photo really carries GPS data.
    const before = await exifr.gps(input);
    expect(before?.latitude).toBeCloseTo(37.808, 2);
    expect(before?.longitude).toBeCloseTo(-122.419, 2);

    const { data } = await sanitizeImage(input);

    // exifr can't read WebP, so check the file's chunks and the raw bytes.
    const chunks = webpChunks(data);
    expect(chunks.filter((c) => METADATA_CHUNKS.includes(c))).toEqual([]);
    expect(data.includes('Croc 3000')).toBe(false);
    expect(data.includes('TestCam')).toBe(false);
    const meta = await sharp(data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.iptc).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(meta.format).toBe('webp');
  });

  it('applies the EXIF orientation before dropping it', async () => {
    // Orientation 6 = rotate 90° clockwise to display, so 800x600 becomes 600x800.
    const input = await photoWithGps({ width: 800, height: 600, orientation: 6 });
    expect((await sharp(input).metadata()).orientation).toBe(6);
    const { width, height, data } = await sanitizeImage(input);
    expect([width, height]).toEqual([600, 800]);
    const meta = await sharp(data).metadata();
    expect([meta.width, meta.height]).toEqual([600, 800]);
    expect(meta.orientation).toBeUndefined();
  });

  it('accepts JPEG, PNG and WebP and returns WebP', async () => {
    for (const format of ['jpeg', 'png', 'webp'] as const) {
      const input = await sharp({ create: { width: 300, height: 200, channels: 4, background: '#fff0' } })
        [format]()
        .toBuffer();
      const out = await sanitizeImage(input);
      expect((await sharp(out.data).metadata()).format).toBe('webp');
      expect([out.width, out.height]).toEqual([300, 200]);
    }
  });

  it('rejects sides under 100 px or over 4096 px', async () => {
    const tiny = await sharp({ create: { width: 99, height: 400, channels: 3, background: '#000' } }).jpeg().toBuffer();
    await expect(sanitizeImage(tiny)).rejects.toBeInstanceOf(ImageRejected);

    const huge = await sharp({ create: { width: 4097, height: 200, channels: 3, background: '#000' } }).jpeg().toBuffer();
    await expect(sanitizeImage(huge)).rejects.toBeInstanceOf(ImageRejected);
  });

  it('rejects files that are not images', async () => {
    await expect(sanitizeImage(Buffer.from('definitely not a photo'))).rejects.toBeInstanceOf(ImageRejected);
  });

  it('keeps the result under 4 MB', async () => {
    // Noise compresses badly, so this pushes the size up.
    const raw = Buffer.alloc(3000 * 3000 * 3);
    for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
    const input = await sharp(raw, { raw: { width: 3000, height: 3000, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
    const { data } = await sanitizeImage(input);
    expect(data.length).toBeLessThan(4 * 1024 * 1024);
  });
});
