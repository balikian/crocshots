'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AUTHOR_MAX, CAPTION_MAX } from '@/lib/config';
import { PrepareError, preparePhoto } from '@/lib/prepare-image';
import styles from './upload.module.css';

const AUTHOR_KEY = 'crocshots:author';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

type Prepared = { blob: Blob; width: number; height: number; preview: string };

export function UploadForm() {
  const router = useRouter();
  const ids = { caption: useId(), author: useId(), consent: useId(), error: useId() };
  const fileInput = useRef<HTMLInputElement>(null);

  const [photo, setPhoto] = useState<Prepared | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [caption, setCaption] = useState('');
  const [consent, setConsent] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The id of the shot just posted, while its page opens. */
  const [postedId, setPostedId] = useState<string | null>(null);

  // The name field is uncontrolled: it is filled from localStorage once it
  // mounts, which avoids a server/client mismatch and an extra render.
  const authorInput = useRef<HTMLInputElement | null>(null);
  const restoreAuthor = (el: HTMLInputElement | null) => {
    authorInput.current = el;
    if (el && !el.value) el.value = (localStorage.getItem(AUTHOR_KEY) ?? '').slice(0, AUTHOR_MAX);
  };

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  // Next.js keeps this page mounted but hidden after navigating away (React
  // Activity), so the form is cleared as soon as a post succeeds (see submit),
  // whatever the visitor taps next. The "Posted" panel shown meanwhile goes
  // away when the page is hidden, so the next visit starts with an empty form.
  useLayoutEffect(() => () => setPostedId(null), []);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await preparePhoto(file);
      setPhoto({ ...prepared, preview: URL.createObjectURL(prepared.blob) });
    } catch (e) {
      setError(e instanceof PrepareError ? e.message : 'Couldn’t process that photo.');
    } finally {
      setPreparing(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!photo) return setError('Choose a photo first.');
    if (!consent) return setError('Confirm that everyone in the photo is OK with it being posted.');
    setError(null);
    setPosting(true);

    const name = (authorInput.current?.value ?? '').trim();
    if (name) localStorage.setItem(AUTHOR_KEY, name);
    else localStorage.removeItem(AUTHOR_KEY);

    const form = new FormData();
    form.append('photo', photo.blob, 'shot.jpg');
    form.append('caption', caption.trim());
    form.append('author', name);
    form.append('consent', 'yes');

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'Upload failed. Try again.');
        setPosting(false);
        return;
      }
      // Clear the form now, not when the page is hidden: tapping another link
      // before the shot's page opens cancels that navigation, and the page
      // would never be hidden. The name field is kept.
      setPhoto(null);
      setCaption('');
      setConsent(false);
      setPosting(false);
      setPostedId(data.id);
      router.push(`/p/${data.id}`);
    } catch {
      setError('Upload failed. Check your connection and try again.');
      setPosting(false);
    }
  }

  if (postedId) {
    return (
      <div className={styles.posted} role="status">
        <p className={styles.postedTitle}>Posted!</p>
        <p className={styles.postedText}>Opening your shot…</p>
        <div className={styles.postedLinks}>
          <Link href={`/p/${postedId}`} className="button-primary">
            See your shot
          </Link>
          <button type="button" className="button-glass glass" onClick={() => setPostedId(null)}>
            Upload another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate aria-describedby={error ? ids.error : undefined}>
      <div
        className={`${styles.drop} ${dragging ? styles.dragging : ''} ${photo ? styles.hasPhoto : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void choose(e.dataTransfer.files[0]);
        }}
      >
        {photo ? (
          <img src={photo.preview} alt="Your photo" className={styles.preview} />
        ) : (
          <div className={styles.dropEmpty}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span className={styles.dropTitle}>{preparing ? 'Getting it ready…' : 'Choose a photo'}</span>
            <span className={styles.dropHint}>JPEG, PNG, WebP or HEIC. Drop it here, or tap to pick.</span>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          className={styles.fileInput}
          aria-label={photo ? 'Choose a different photo' : 'Choose a photo'}
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = '';
          }}
          disabled={preparing || posting}
        />
      </div>
      {photo && (
        <button type="button" className={styles.change} onClick={() => fileInput.current?.click()} disabled={posting}>
          Choose a different photo
        </button>
      )}

      <div className={styles.field}>
        <div className={styles.labelRow}>
          <label htmlFor={ids.caption}>Caption</label>
          <span className={styles.optional}>
            Optional · {caption.length}/{CAPTION_MAX}
          </span>
        </div>
        <input
          id={ids.caption}
          className={styles.input}
          value={caption}
          maxLength={CAPTION_MAX}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Lime Crocs at the beach"
          autoComplete="off"
        />
      </div>

      <div className={styles.field}>
        <div className={styles.labelRow}>
          <label htmlFor={ids.author}>Your name or handle</label>
          <span className={styles.optional}>Optional</span>
        </div>
        <input
          id={ids.author}
          className={styles.input}
          ref={restoreAuthor}
          defaultValue=""
          maxLength={AUTHOR_MAX}
          placeholder="Anonymous"
          autoComplete="nickname"
        />
      </div>

      <label className={styles.consent} htmlFor={ids.consent}>
        <input id={ids.consent} type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        <span>Everyone in this photo is OK with it being posted.</span>
      </label>

      {error && (
        <p id={ids.error} className={styles.error} role="alert">
          {error}
        </p>
      )}

      <button type="submit" className={`button-primary ${styles.submit}`} disabled={posting || preparing}>
        {posting ? 'Posting…' : 'Post shot'}
      </button>
      <p className={styles.fine}>Location data is stripped from every photo before it’s stored.</p>
    </form>
  );
}
