'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { crocPercent, votesLabel } from '@/lib/format';
import type { GridKind, Photo } from '@/lib/photos';
import styles from './PhotoGrid.module.css';

export function PhotoGrid({ kind, initial, hasMore: initialHasMore }: { kind: GridKind; initial: Photo[]; hasMore: boolean }) {
  const [photos, setPhotos] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function loadMore() {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/photos?kind=${kind}&offset=${photos.length}`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const page = (await res.json()) as { photos: Photo[]; hasMore: boolean };
      setPhotos((current) => {
        const seen = new Set(current.map((p) => p.id));
        return [...current, ...page.photos.filter((p) => !seen.has(p.id))];
      });
      setHasMore(page.hasMore);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  if (photos.length === 0) return <EmptyGrid kind={kind} />;

  return (
    <>
      <ol className={styles.grid}>
        {photos.map((photo, i) => {
          const total = photo.croc + photo.nots;
          return (
            <li key={photo.id}>
              <Link href={`/p/${photo.id}`} className={styles.tile}>
                <Image
                  src={photo.url}
                  alt={photo.caption ? `Photo: ${photo.caption}` : 'A shot posted to Crocshots'}
                  fill
                  sizes="(max-width: 720px) 50vw, (max-width: 1240px) 33vw, 400px"
                  className={styles.image}
                  priority={i < 4}
                />
                <div className={styles.overlay}>
                  {kind === 'top' && <span className={styles.rank}>#{i + 1}</span>}
                  <div className={styles.meta}>
                    {photo.caption && <p className={styles.caption}>{photo.caption}</p>}
                    <p className={styles.stats}>
                      {kind === 'top'
                        ? `${crocPercent(photo.croc, photo.nots)}% Croc · ${votesLabel(total)}`
                        : `${photo.author || 'Anonymous'} · ${photo.ago}`}
                    </p>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
      {(hasMore || error) && (
        <div className={styles.more}>
          <button type="button" className="button-glass glass" onClick={loadMore} disabled={loading}>
            {loading ? 'Loading…' : error ? 'Try again' : 'Load more'}
          </button>
        </div>
      )}
    </>
  );
}

function EmptyGrid({ kind }: { kind: GridKind }) {
  return (
    <div className={styles.empty}>
      <img src="/icons/croc-thumb-up.svg" alt="" width={140} height={140} />
      <h2 className={styles.emptyTitle}>{kind === 'top' ? 'No shots have made it yet' : 'No shots yet'}</h2>
      <p className={styles.emptyText}>
        {kind === 'top' ? 'A shot needs at least 3 votes. Go cast some.' : 'Be the first to post one.'}
      </p>
      <Link href={kind === 'top' ? '/' : '/upload'} className="button-primary">
        {kind === 'top' ? 'Start voting' : 'Upload a shot'}
      </Link>
    </div>
  );
}

export function GridSkeleton() {
  return (
    <ol className={styles.grid} aria-busy="true">
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i}>
          <div className={`${styles.tile} ${styles.skeleton}`} />
        </li>
      ))}
    </ol>
  );
}
