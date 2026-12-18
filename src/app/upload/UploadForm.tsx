'use client';

import Link from 'next/link';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { AUTHOR_MAX, CAPTION_MAX } from '@/lib/config';
import { type CropArea, PrepareError, preparePhoto } from '@/lib/prepare-image';
import { CropEditor } from './CropEditor';
import styles from './upload.module.css';

const AUTHOR_KEY = 'crocshots:author';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

type Prepared = { blob: Blob; width: number; height: number; preview: string };
/** The photo as chosen, before any crop. Crops are cut again from `file`. */
type Original = Prepared & { file: File };

export function UploadForm() {
  const ids = { caption: useId(), author: useId(), consent: useId(), error: useId() };
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  const [original, setOriginal] = useState<Original | null>(null);
  /** What gets posted: the original, or the cropped version. */
  const [photo, setPhoto] = useState<Prepared | null>(null);
  const [crop, setCrop] = useState<CropArea | null>(null);
  const [cropping, setCropping] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [caption, setCaption] = useState('');
  const [consent, setConsent] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The shot just posted, shown with the "waiting for approval" note. */
  const [posted, setPosted] = useState<{ id: string; url: string } | null>(null);

  // The name field is uncontrolled: it is filled from localStorage once it
  // mounts, which avoids a server/client mismatch and an extra render.
  const authorInput = useRef<HTMLInputElement | null>(null);
  const restoreAuthor = (el: HTMLInputElement | null) => {
    authorInput.current = el;
    if (el && !el.value) el.value = (localStorage.getItem(AUTHOR_KEY) ?? '').slice(0, AUTHOR_MAX);
  };

  // Preview URLs are freed only when replaced. Freeing them in an effect
  // cleanup would break them when Next.js hides this page and shows it again.
  const previews = useRef(new Set<string>());
  const newPreview = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    previews.current.add(url);
    return url;
  };
  const freePreviews = (keep?: string) => {
    for (const url of previews.current) {
      if (url === keep) continue;
      URL.revokeObjectURL(url);
      previews.current.delete(url);
    }
  };

  // Next.js keeps this page mounted but hidden after navigating away (React
  // Activity), so the form is cleared as soon as a post succeeds (see submit),
  // whatever the visitor taps next. The "Posted" panel shown meanwhile goes
  // away when the page is hidden, so the next visit starts with an empty form.
  useLayoutEffect(() => () => setPosted(null), []);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await preparePhoto(file);
      freePreviews();
      const preview = newPreview(prepared.blob);
      setOriginal({ ...prepared, preview, file });
      setPhoto({ ...prepared, preview });
      setCrop(null);
      setCropping(false);
    } catch (e) {
      setError(e instanceof PrepareError ? e.message : 'Couldn’t process that photo.');
    } finally {
      setPreparing(false);
    }
  }

  async function applyCrop(area: CropArea) {
    if (!original) return;
    setError(null);
    setPreparing(true);
    try {
      const prepared = await preparePhoto(original.file, area);
      freePreviews(original.preview);
      setPhoto({ ...prepared, preview: newPreview(prepared.blob) });
      setCrop(area);
      setCropping(false);
    } catch (e) {
      setError(e instanceof PrepareError ? e.message : 'Couldn’t crop that photo.');
    } finally {
      setPreparing(false);
    }
  }

  function undoCrop() {
    if (!original) return;
    freePreviews(original.preview);
    setPhoto({ blob: original.blob, width: original.width, height: original.height, preview: original.preview });
    setCrop(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!photo) return setError('Choose a photo first.');
    if (cropping) return setError('Apply or cancel the crop first.');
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
      // Clear the form now, not when the page is hidden, so it is empty
      // whatever the visitor does next. The name field is kept.
      freePreviews();
      setOriginal(null);
      setPhoto(null);
      setCrop(null);
      setCropping(false);
      setCaption('');
      setConsent(false);
      setPosting(false);
      setPosted({ id: data.id, url: data.url });
    } catch {
      setError('Upload failed. Check your connection and try again.');
      setPosting(false);
    }
  }

  if (posted) {
    return (
      <div className={styles.posted} role="status">
        <img src={posted.url} alt="Your shot" className={styles.postedImage} />
        <p className={styles.postedTitle}>Thanks!</p>
        <p className={styles.postedText}>
          Your shot goes live once it’s approved. Until then, only you can see it.
        </p>
        <div className={styles.postedLinks}>
          <Link href="/" className="button-primary">
            Keep voting
          </Link>
          <Link href={`/p/${posted.id}`} className="button-glass glass">
            See your shot
          </Link>
          <button type="button" className="button-glass glass" onClick={() => setPosted(null)}>
            Upload another
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate aria-describedby={error ? ids.error : undefined}>
      {cropping && original ? (
        <CropEditor
          src={original.preview}
          initial={crop}
          busy={preparing}
          onCancel={() => setCropping(false)}
          onApply={applyCrop}
        />
      ) : (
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
      )}

      {/* Opens the camera straight away on phones. Hidden on computers, which ignore `capture`. */}
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className={styles.hiddenInput}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {!photo && !preparing && (
        <button type="button" className={`button-glass glass ${styles.camera}`} onClick={() => cameraInput.current?.click()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
          Take a photo
        </button>
      )}
      {photo && !cropping && (
        <div className={styles.photoTools}>
          <button type="button" className={styles.change} onClick={() => setCropping(true)} disabled={posting || preparing}>
            {crop ? 'Change crop' : 'Crop'}
          </button>
          {crop && (
            <button type="button" className={styles.change} onClick={undoCrop} disabled={posting || preparing}>
              Undo crop
            </button>
          )}
          <button type="button" className={styles.change} onClick={() => fileInput.current?.click()} disabled={posting || preparing}>
            Choose a different photo
          </button>
        </div>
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

      <button type="submit" className={`button-primary ${styles.submit}`} disabled={posting || preparing || cropping}>
        {posting ? 'Posting…' : 'Post shot'}
      </button>
      <p className={styles.fine}>Location data is stripped from every photo before it’s stored.</p>
    </form>
  );
}
