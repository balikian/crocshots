import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { GridSkeleton, PhotoGrid } from '@/components/PhotoGrid';
import { listPhotos } from '@/lib/photos';

export const metadata: Metadata = {
  title: 'Hall of Fame',
  description: 'The most Croc shots on Crocshots, ranked by vote.',
};

export default function TopPage() {
  return (
    <div className="page">
      <Nav current="top" />
      <main className="page-main">
        <h1 className="page-title">Hall of Fame</h1>
        <p className="page-lede">The shots the crowd calls Croc. Each one needs at least 3 votes.</p>
        <Suspense fallback={<GridSkeleton />}>
          <Grid />
        </Suspense>
      </main>
    </div>
  );
}

async function Grid() {
  await connection(); // fresh on every request, never at build time
  const { photos, hasMore } = await listPhotos('top');
  return <PhotoGrid kind="top" initial={photos} hasMore={hasMore} />;
}
