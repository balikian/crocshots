import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import type { Photo } from '@/lib/photos';

/**
 * Branded share images for one shot:
 * - `story`: 1080×1920, for Instagram Stories (and saving to post anywhere).
 * - `link`: 1200×630, the Open Graph image shown in link previews.
 * Both carry the logo and a call to vote and post your own at crocshots.com.
 */
export type CardKind = 'story' | 'link';

export const CARD_SIZES: Record<CardKind, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  link: { width: 1200, height: 630 },
};

const INK = '#0a0a0a';
const SMOKE = '#a3a3a3';
const WHITE = '#ffffff';
const GRAPHITE = '#2b2b2b';

// Fonts and brand art don't depend on the request, so read them once. Each
// path is written out in full so the build bundles just these files.
const assets = Promise.all([
  readFile(join(process.cwd(), 'assets/fonts/space-grotesk-latin-500-normal.woff')),
  readFile(join(process.cwd(), 'assets/fonts/space-grotesk-latin-700-normal.woff')),
  readFile(join(process.cwd(), 'assets/fonts/inter-latin-500-normal.woff')),
  readFile(join(process.cwd(), 'assets/fonts/inter-latin-600-normal.woff')),
  readFile(join(process.cwd(), 'design/logo/crocshots-mark.svg')),
  readFile(join(process.cwd(), 'design/icons/croc-thumb-up-small.svg')),
  readFile(join(process.cwd(), 'design/icons/croc-thumb-down-small.svg')),
]).then(([grotesk500, grotesk700, inter500, inter600, logo, thumbUp, thumbDown]) => ({
  fonts: [
    { name: 'Space Grotesk', data: grotesk500, weight: 500 as const, style: 'normal' as const },
    { name: 'Space Grotesk', data: grotesk700, weight: 700 as const, style: 'normal' as const },
    { name: 'Inter', data: inter500, weight: 500 as const, style: 'normal' as const },
    { name: 'Inter', data: inter600, weight: 600 as const, style: 'normal' as const },
  ],
  // The mark uses currentColor; on the dark card it is white.
  logo: svgDataUri(logo.toString('utf8').replaceAll('currentColor', WHITE)),
  thumbUp: svgDataUri(thumbUp.toString('utf8')),
  thumbDown: svgDataUri(thumbDown.toString('utf8')),
}));

function svgDataUri(svg: string) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The largest size with the photo's shape that fits in maxW×maxH, so nothing is cropped. */
function fit(photo: Photo, maxW: number, maxH: number) {
  const scale = Math.min(maxW / photo.width, maxH / photo.height);
  return { w: Math.round(photo.width * scale), h: Math.round(photo.height * scale) };
}

/**
 * The photo resized to w×h as a JPEG data URI. Done with sharp, since the card
 * renderer can't read WebP.
 */
async function photoAt(photo: Photo, w: number, h: number) {
  const res = await fetch(photo.url);
  if (!res.ok) throw new Error(`photo fetch failed: ${res.status}`);
  const source = Buffer.from(await res.arrayBuffer());
  const resized = await sharp(source).resize(w, h, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
  return `data:image/jpeg;base64,${resized.toString('base64')}`;
}

function clip(text: string, max: number) {
  const t = text.trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

function Wordmark({ logo, size }: { logo: string; size: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.32 }}>
      <img src={logo} width={size * 1.6} height={size} alt="" />
      <span
        style={{
          fontFamily: 'Space Grotesk',
          fontWeight: 700,
          fontSize: size,
          letterSpacing: '-0.04em',
          lineHeight: 1,
          color: WHITE,
        }}
      >
        crocshots
      </span>
    </div>
  );
}

function Pill({ children, size }: { children: string; size: number }) {
  return (
    <div
      style={{
        display: 'flex',
        background: WHITE,
        color: INK,
        fontFamily: 'Space Grotesk',
        fontWeight: 700,
        fontSize: size,
        letterSpacing: '-0.02em',
        padding: `${size * 0.42}px ${size}px`,
        borderRadius: 999,
      }}
    >
      {children}
    </div>
  );
}

/** Renders the card as a JPEG Response (smaller than the PNG the renderer makes). */
export async function renderCard(photo: Photo, kind: CardKind): Promise<Response> {
  const { fonts, logo, thumbUp, thumbDown } = await assets;
  const { width, height } = CARD_SIZES[kind];
  const caption = photo.caption ? `“${clip(photo.caption, kind === 'story' ? 90 : 70)}”` : '';

  let element: React.ReactElement;
  if (kind === 'story') {
    const { w: photoW, h: photoH } = fit(photo, 936, caption ? 1000 : 1100);
    const image = await photoAt(photo, photoW, photoH);
    element = (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '96px 72px 104px',
          background: INK,
          fontFamily: 'Inter',
          color: WHITE,
        }}
      >
        <Wordmark logo={logo} size={64} />
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36 }}>
          <img src={image} width={photoW} height={photoH} alt="" style={{ borderRadius: 40, background: GRAPHITE }} />
          {caption && (
            <div style={{ display: 'flex', maxWidth: 900, fontSize: 40, fontWeight: 600, lineHeight: 1.25, textAlign: 'center' }}>
              {caption}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
            <img src={thumbDown} width={120} height={120} alt="" />
            <div style={{ display: 'flex', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 92, letterSpacing: '-0.03em' }}>
              Croc or Not?
            </div>
            <img src={thumbUp} width={120} height={120} alt="" />
          </div>
          <div style={{ display: 'flex', fontSize: 38, fontWeight: 500, color: SMOKE }}>Vote on this shot, then post your own</div>
          <Pill size={50}>crocshots.com</Pill>
        </div>
      </div>
    );
  } else {
    const { w: photoW, h: photoH } = fit(photo, 420, 534);
    const image = await photoAt(photo, photoW, photoH);
    element = (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          padding: 48,
          gap: 56,
          background: INK,
          fontFamily: 'Inter',
          color: WHITE,
        }}
      >
        <img src={image} width={photoW} height={photoH} alt="" style={{ borderRadius: 28, background: GRAPHITE }} />
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: 534, flex: 1 }}>
          <Wordmark logo={logo} size={44} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 84, lineHeight: 1, letterSpacing: '-0.03em' }}>
              Croc or Not?
            </div>
            {caption && <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, lineHeight: 1.25 }}>{caption}</div>}
            {photo.author && <div style={{ display: 'flex', fontSize: 26, fontWeight: 500, color: SMOKE }}>{`by ${clip(photo.author, 40)}`}</div>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <img src={thumbDown} width={72} height={72} alt="" />
            <img src={thumbUp} width={72} height={72} alt="" />
            <div style={{ display: 'flex', marginLeft: 12 }}>
              <Pill size={30}>Vote at crocshots.com</Pill>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const png = await new ImageResponse(element, { width, height, fonts }).arrayBuffer();
  const jpeg = await sharp(Buffer.from(png)).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Disposition': `inline; filename="crocshots-${photo.id}${kind === 'story' ? '-story' : ''}.jpg"`,
      // An hour at the edge: a hidden or deleted shot drops out within the hour.
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
