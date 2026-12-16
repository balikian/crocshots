import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { Nav } from '@/components/Nav';
import { GridSkeleton, PhotoGrid } from '@/components/PhotoGrid';
import { listPhotos } from '@/lib/photos';

export const metadata: Metadata = {
  title: 'Fresh',
  description: 'The newest shots on Crocshots.',
};

export default function FreshPage() {
  return (
    <div className="page">
      <Nav current="fresh" />
      <main className="page-main">
        <h1 className="page-title">Fresh</h1>
        <p className="page-lede">The newest shots, straight off the phone.</p>
        <Suspense fallback={<GridSkeleton />}>
          <Grid />
        </Suspense>
      </main>
    </div>
  );
}

async function Grid() {
  await connection(); // fresh on every request, never at build time
  const { photos, hasMore } = await listPhotos('fresh');
  return <PhotoGrid kind="fresh" initial={photos} hasMore={hasMore} />;
}
