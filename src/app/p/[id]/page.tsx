import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { VoteFallback } from '@/components/VoteFallback';
import { VoteScreen } from '@/components/VoteScreen';
import { getShotForViewer, getViewer, getVisiblePhoto } from '@/lib/photos';
import { readVoterId } from '@/lib/request';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const photo = await getVisiblePhoto(id);
  // Not visible: past the proxy, that's the uploader's own shot waiting for
  // approval (or one hidden a moment ago).
  if (!photo) return { title: 'Your shot', robots: { index: false } };

  const title = photo.caption ? `“${photo.caption}”` : 'Croc or Not?';
  const fullTitle = `${title} | Crocshots`;
  const description = `Shot by ${photo.author || 'Anonymous'}. Is it Croc or Not? Cast your vote.`;
  // The branded card (src/lib/share-card.tsx): the shot, the logo and a call to vote.
  const image = { url: `/p/${photo.id}/card.jpg`, width: 1200, height: 630, alt: photo.caption || 'A shot on Crocshots' };
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: `/p/${photo.id}` },
    openGraph: { title: fullTitle, description, url: `/p/${photo.id}`, type: 'article', images: [image] },
    twitter: { card: 'summary_large_image', title: fullTitle, description, images: [image] },
  };
}

export default function PhotoPage({ params }: Props) {
  return (
    <>
      <Nav current={null} overlay />
      <main>
        <Suspense fallback={<VoteFallback />}>
          <Shot params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function Shot({ params }: Props) {
  const { id } = await params;
  // The proxy already answers 404 for missing and hidden shots; this covers
  // the moment between that check and now. A shot waiting for approval is
  // shown only to the person who posted it.
  const voterId = await readVoterId();
  const shot = await getShotForViewer(id, voterId);
  if (!shot) notFound();
  const { photo, pending } = shot;
  const viewer = await getViewer(photo.id, voterId);
  return (
    <>
      <h1 className="visually-hidden">{photo.caption || 'Croc or not?'}</h1>
      <VoteScreen key={photo.id} initialPhoto={photo} mode="single" initialViewer={viewer} pending={pending} />
    </>
  );
}
