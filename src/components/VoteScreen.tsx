'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoteResponse } from '@/app/api/vote/route';
import { REPORT_REASONS, type ReportReason } from '@/lib/config';
import { byline, crocPercent, verdictLine, votesLabel, type VoteValue } from '@/lib/format';
import type { NextShot, Photo, Viewer } from '@/lib/photos';
import styles from './VoteScreen.module.css';

type Phase = 'voting' | 'result' | 'own' | 'done';
type Result = { croc: number; nots: number; yourVote: VoteValue | null };

type Props = {
  initialPhoto: Photo | null;
  /** 'stream' is the endless Vote page; 'single' is /p/[id]. */
  mode: 'stream' | 'single';
  initialViewer?: Viewer;
};

const SWIPE_THRESHOLD = 80;

function initialPhase(photo: Photo | null, viewer?: Viewer): Phase {
  if (!photo) return 'done';
  if (viewer?.isOwn) return 'own';
  if (viewer?.yourVote) return 'result';
  return 'voting';
}

/** Results to show straight away for a shot the viewer voted on or uploaded. */
function initialResult(photo: Photo | null, viewer?: Viewer): Result | null {
  return photo && (viewer?.yourVote || viewer?.isOwn)
    ? { croc: photo.croc, nots: photo.nots, yourVote: viewer.yourVote }
    : null;
}

export function VoteScreen({ initialPhoto, mode, initialViewer }: Props) {
  const router = useRouter();
  const [photo, setPhoto] = useState(initialPhoto);
  const [phase, setPhase] = useState<Phase>(() => initialPhase(initialPhoto, initialViewer));
  const [result, setResult] = useState<Result | null>(() => initialResult(initialPhoto, initialViewer));
  const [reportOpen, setReportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragX, setDragX] = useState(0);

  const skipped = useRef<string[]>([]);
  const prefetched = useRef<{ forId: string; promise: Promise<NextShot> } | null>(null);
  const toldSeenAll = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const showToast = useCallback((message: string) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // ---- Fetching the next shot -------------------------------------------

  const fetchNext = useCallback(async (excludeId?: string): Promise<NextShot> => {
    const exclude = [...skipped.current, ...(excludeId ? [excludeId] : [])];
    const res = await fetch(`/api/next?exclude=${encodeURIComponent(exclude.join(','))}`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('next failed');
    const next = (await res.json()) as NextShot;
    if (next.photo) new Image().src = next.photo.url; // warm the cache
    return next;
  }, []);

  /** Start loading the shot after `currentId` while the voter reads the result. */
  const prefetchAfter = useCallback(
    (currentId: string) => {
      if (mode !== 'stream') return;
      const promise = fetchNext(currentId);
      promise.catch(() => {});
      prefetched.current = { forId: currentId, promise };
    },
    [fetchNext, mode],
  );

  const advance = useCallback(async () => {
    if (mode === 'single') {
      router.push('/');
      return;
    }
    if (!photo) return;
    setLoading(true);
    setReportOpen(false);
    try {
      const cached = prefetched.current?.forId === photo.id ? prefetched.current.promise : null;
      prefetched.current = null;
      const next = await (cached ?? fetchNext(photo.id)).catch(() => fetchNext(photo.id));
      setPhoto(next.photo);
      setResult(initialResult(next.photo, next.viewer));
      setDragX(0);
      setPhase(initialPhase(next.photo, next.viewer));
      if (next.seenAll && !toldSeenAll.current) {
        toldSeenAll.current = true;
        showToast('You’ve judged every shot. Here are some you’ve seen.');
      }
    } catch {
      showToast('Couldn’t load the next shot. Check your connection.');
    } finally {
      setLoading(false);
    }
  }, [fetchNext, mode, photo, router, showToast]);

  // ---- Actions -------------------------------------------------------------

  const vote = useCallback(
    async (value: VoteValue) => {
      if (!photo || phase !== 'voting') return;
      const optimistic: Result = {
        croc: photo.croc + (value === 'croc' ? 1 : 0),
        nots: photo.nots + (value === 'not' ? 1 : 0),
        yourVote: value,
      };
      setResult(optimistic);
      setPhase('result');
      setDragX(0);
      prefetchAfter(photo.id);

      try {
        const res = await fetch('/api/vote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoId: photo.id, vote: value }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error ?? 'Your vote didn’t go through.');
          if (res.status === 404 || res.status === 403) {
            void advance();
          } else {
            setPhase('voting');
            setResult(null);
          }
          return;
        }
        const v = data as VoteResponse;
        setResult({ croc: v.croc, nots: v.nots, yourVote: v.yourVote });
      } catch {
        showToast('Your vote didn’t go through. Try again.');
        setPhase('voting');
        setResult(null);
      }
    },
    [advance, phase, photo, prefetchAfter, showToast],
  );

  const skip = useCallback(() => {
    if (!photo) return;
    if (phase === 'voting') {
      skipped.current = [...skipped.current.slice(-90), photo.id];
    }
    void advance();
  }, [advance, phase, photo]);

  const share = useCallback(async () => {
    if (!photo) return;
    const url = `${window.location.origin}/p/${photo.id}`;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.share) {
      try {
        await navigator.share({ title: photo.caption || 'Croc or Not?', url });
      } catch {
        // dismissed
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied');
    } catch {
      showToast(url);
    }
  }, [photo, showToast]);

  const report = useCallback(
    async (reason: ReportReason) => {
      if (!photo) return;
      setReportOpen(false);
      try {
        const res = await fetch('/api/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoId: photo.id, reason }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error ?? 'The report didn’t go through.');
          return;
        }
        showToast('Thanks. We’ll take a look.');
        if (mode === 'stream') {
          skipped.current = [...skipped.current.slice(-90), photo.id];
          void advance();
        }
      } catch {
        showToast('The report didn’t go through. Try again.');
      }
    },
    [advance, mode, photo, showToast],
  );

  // ---- Keyboard ------------------------------------------------------------

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || reportOpen || loading) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const onControl = !!target?.closest('button, a');

      if (phase === 'voting') {
        if (e.key === 'ArrowLeft') vote('not');
        else if (e.key === 'ArrowRight') vote('croc');
        else if (e.key === 's' || e.key === 'S') skip();
        else return;
      } else if (phase === 'result' || phase === 'own') {
        if (e.key === 'ArrowRight' || (e.key === 'Enter' && !onControl)) void advance();
        else if ((e.key === 's' || e.key === 'S') && mode === 'stream') skip();
        else return;
      } else {
        return;
      }
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, loading, mode, phase, reportOpen, skip, vote]);

  // ---- Swipe (touch only) --------------------------------------------------

  const drag = useRef<{ x: number; y: number; id: number; horizontal: boolean | null } | null>(null);

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType !== 'touch' || phase !== 'voting') return;
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, horizontal: null };
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.horizontal === null && Math.hypot(dx, dy) > 10) d.horizontal = Math.abs(dx) > Math.abs(dy);
    if (d.horizontal) setDragX(dx);
  }
  function onPointerEnd(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (d.horizontal && Math.abs(dx) > SWIPE_THRESHOLD) vote(dx > 0 ? 'croc' : 'not');
    else setDragX(0);
  }

  // ---- Render ----------------------------------------------------------------

  if (phase === 'done' || !photo) return <NoShots />;

  const total = result ? result.croc + result.nots : 0;
  const pct = result ? crocPercent(result.croc, result.nots) : 0;
  const swipeHint = dragX > 24 ? 'croc' : dragX < -24 ? 'not' : null;

  return (
    <div className={styles.screen}>
      <div
        className={styles.stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <PhotoView key={photo.id} photo={photo} dragX={dragX} />
      </div>

      <div className={styles.scrimTop} aria-hidden="true" />
      <div className={styles.scrimBottom} aria-hidden="true" />

      {swipeHint && (
        <div className={`${styles.swipeBadge} ${swipeHint === 'croc' ? styles.swipeRight : styles.swipeLeft}`} aria-hidden="true">
          <img src={swipeHint === 'croc' ? '/icons/croc-thumb-up-small.svg' : '/icons/croc-thumb-down-small.svg'} alt="" width={56} height={56} />
        </div>
      )}

      <div className={styles.toastWrap} aria-live="polite" role="status">
        {toast && <div className={styles.toast}>{toast}</div>}
      </div>

      <div className={styles.bottom}>
        <div className={styles.caption}>
          {photo.caption && <p className={styles.captionText}>{photo.caption}</p>}
          <p className={styles.byline}>{byline(photo.author, photo.ago)}</p>
        </div>

        <div className={styles.center}>
          {phase === 'voting' ? (
            <div className={styles.voting}>
              <p className={styles.eyebrow}>Croc or not?</p>
              <div className={styles.voteRow}>
                <div className={styles.voteItem}>
                  <button type="button" className={styles.voteButton} onClick={() => vote('not')} aria-label="Vote Not" aria-keyshortcuts="ArrowLeft">
                    <img src="/icons/croc-thumb-down-small.svg" alt="" width={68} height={68} className={styles.voteIcon} />
                    <span className={styles.voteLabelInside}>Not</span>
                  </button>
                  <span className={styles.voteLabel} aria-hidden="true">
                    Not <span className={styles.key}>←</span>
                  </span>
                </div>
                <div className={styles.voteItem}>
                  <button type="button" className={styles.voteButton} onClick={() => vote('croc')} aria-label="Vote Croc" aria-keyshortcuts="ArrowRight">
                    <img src="/icons/croc-thumb-up-small.svg" alt="" width={68} height={68} className={styles.voteIcon} />
                    <span className={styles.voteLabelInside}>Croc</span>
                  </button>
                  <span className={styles.voteLabel} aria-hidden="true">
                    Croc <span className={styles.key}>→</span>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className={styles.result}>
              {phase === 'own' && <p className={styles.eyebrow}>Your shot</p>}
              {total > 0 ? (
                <>
                  <div className={styles.pctRow}>
                    <span className={styles.pct}>{pct}%</span>
                    <span className={styles.pctLabel}>say Croc</span>
                  </div>
                  <div className={styles.bar} role="img" aria-label={`${pct}% Croc, ${100 - pct}% Not`}>
                    <div className={styles.barFill} style={{ width: `${pct}%` }} />
                  </div>
                  <p className={styles.verdict}>
                    {phase === 'own' ? 'Votes so far' : verdictLine(result!.croc, result!.nots, result!.yourVote)} ·{' '}
                    {votesLabel(total)}
                  </p>
                </>
              ) : (
                <p className={styles.noVotes}>No votes yet. Share it to get some.</p>
              )}
              <button type="button" className={styles.nextButton} onClick={() => void advance()} disabled={loading} aria-keyshortcuts="ArrowRight Enter">
                Next shot
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12h14M13 6l6 6-6 6" />
                </svg>
              </button>
            </div>
          )}
        </div>

        <div className={styles.actions}>
          {phase === 'voting' && mode === 'stream' && (
            <button type="button" className={styles.action} onClick={skip} disabled={loading} aria-keyshortcuts="S">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
              <span>Skip</span>
            </button>
          )}
          <button type="button" className={styles.action} onClick={share}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
            </svg>
            <span>Share</span>
          </button>
          {phase !== 'own' && (
            <ReportButton open={reportOpen} onOpenChange={setReportOpen} onReport={report} />
          )}
        </div>

        {phase === 'voting' && <p className={styles.swipeTip}>Swipe right for Croc, left for Not</p>}
      </div>
    </div>
  );
}

function PhotoView({ photo, dragX }: { photo: Photo; dragX: number }) {
  const [loaded, setLoaded] = useState(false);
  const alt = photo.caption ? `Photo: ${photo.caption}` : 'A shot posted to Crocshots';
  return (
    <>
      {/* Blurred copy fills the screen behind the whole photo. */}
      <img className={styles.photoFill} src={photo.url} alt="" aria-hidden="true" />
      <img
        className={`${styles.photo} ${loaded ? styles.photoLoaded : ''}`}
        src={photo.url}
        alt={alt}
        width={photo.width}
        height={photo.height}
        onLoad={() => setLoaded(true)}
        ref={(img) => {
          if (img?.complete) setLoaded(true);
        }}
        style={dragX ? { transform: `translateX(${dragX}px) rotate(${dragX / 40}deg)`, transition: 'none' } : undefined}
        draggable={false}
      />
    </>
  );
}

function ReportButton({
  open,
  onOpenChange,
  onReport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReport: (reason: ReportReason) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector('button')?.focus();
    function onDown(e: PointerEvent) {
      if (!wrap.current?.contains(e.target as Node)) onOpenChange(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onOpenChange(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div className={styles.reportWrap} ref={wrap}>
      <button
        ref={trigger}
        type="button"
        className={`${styles.action} ${styles.reportTrigger}`}
        aria-label="Report this shot"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 21V4M5 4h11l-2 4 2 4H5" />
        </svg>
        <span>Report</span>
      </button>
      {open && (
        <div className={styles.reportMenu} ref={menu} role="group" aria-label="Why are you reporting this shot?">
          <p className={styles.reportTitle}>What’s wrong with it?</p>
          {(Object.keys(REPORT_REASONS) as ReportReason[]).map((reason) => (
            <button key={reason} type="button" className={styles.reportItem} onClick={() => onReport(reason)}>
              {REPORT_REASONS[reason]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Shown only when the site has no visible shots at all. */
function NoShots() {
  return (
    <div className={styles.done}>
      <img src="/icons/croc-thumb-up.svg" alt="" width={160} height={160} className={styles.doneIcon} />
      <h2 className={styles.doneTitle}>No shots yet</h2>
      <p className={styles.doneText}>Spotted someone in Crocs? Be the first to post one.</p>
      <div className={styles.doneLinks}>
        <Link href="/upload" className="button-primary">
          Upload a shot
        </Link>
      </div>
    </div>
  );
}
