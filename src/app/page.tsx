import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { VoteFallback } from '@/components/VoteFallback';
import { VoteScreen } from '@/components/VoteScreen';
import { nextPhotoFor } from '@/lib/photos';
import { readVoterId } from '@/lib/request';

export default function VotePage() {
  return (
    <>
      <Nav current="vote" overlay />
      <main>
        <h1 className="visually-hidden">Croc or not?</h1>
        <Suspense fallback={<VoteFallback />}>
          <FirstShot />
        </Suspense>
      </main>
    </>
  );
}

async function FirstShot() {
  const voterId = await readVoterId();
  const { photo, viewer } = await nextPhotoFor(voterId ?? '');
  return <VoteScreen initialPhoto={photo} initialViewer={viewer} mode="stream" />;
}
