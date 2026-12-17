/**
 * Lists the chunks in a WebP file. WebP keeps metadata in its own chunks
 * (EXIF, XMP, ICCP), so a clean file has none of those. exifr can't read
 * WebP, so the tests check the chunks directly.
 */
export function webpChunks(file: Buffer): string[] {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WEBP') {
    throw new Error('not a WebP file');
  }
  const chunks: string[] = [];
  let at = 12;
  while (at + 8 <= file.length) {
    chunks.push(file.toString('latin1', at, at + 4));
    const size = file.readUInt32LE(at + 4);
    at += 8 + size + (size % 2); // chunks are padded to an even length
  }
  return chunks;
}

export const METADATA_CHUNKS = ['EXIF', 'XMP ', 'ICCP'];
