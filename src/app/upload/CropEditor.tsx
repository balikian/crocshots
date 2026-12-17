'use client';

import { useState } from 'react';
import ReactCrop, { centerCrop, makeAspectCrop, type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import type { CropArea } from '@/lib/prepare-image';
import styles from './upload.module.css';

const SHAPES = [
  { label: 'Free', aspect: undefined },
  { label: 'Square', aspect: 1 },
  { label: '4:5', aspect: 4 / 5 },
  { label: '9:16', aspect: 9 / 16 },
] as const;

/** The largest centred crop with this shape, at 90% of the photo's tighter side. */
function centred(aspect: number, width: number, height: number): PercentCrop {
  const byWidth = makeAspectCrop({ unit: '%', width: 90 }, aspect, width, height);
  const fits = byWidth.height <= 100;
  const crop = fits ? byWidth : makeAspectCrop({ unit: '%', height: 90 }, aspect, width, height);
  return centerCrop(crop, width, height);
}

/**
 * Crop the photo before posting. Works on the whole (uncropped) preview and
 * reports the crop in percent, so the upload can be cut from the
 * full-resolution original.
 */
export function CropEditor({
  src,
  initial,
  busy,
  onCancel,
  onApply,
}: {
  src: string;
  initial: CropArea | null;
  busy: boolean;
  onCancel: () => void;
  onApply: (area: CropArea) => void;
}) {
  const [crop, setCrop] = useState<PercentCrop | undefined>(
    initial ? { unit: '%', ...initial } : { unit: '%', x: 5, y: 5, width: 90, height: 90 },
  );
  const [shape, setShape] = useState<(typeof SHAPES)[number]>(SHAPES[0]);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  function pickShape(next: (typeof SHAPES)[number]) {
    setShape(next);
    if (next.aspect && size) setCrop(centred(next.aspect, size.width, size.height));
  }

  const usable = !!crop && crop.width > 0 && crop.height > 0;

  return (
    <div className={styles.cropper}>
      <div className={styles.cropHead}>
        <p className={styles.cropTitle}>Crop your shot</p>
        <p className={styles.cropHint}>Drag the box or its corners. Handy for cropping out anyone who didn’t sign up for this.</p>
      </div>

      <div className={styles.shapes} role="group" aria-label="Crop shape">
        {SHAPES.map((s) => (
          <button
            key={s.label}
            type="button"
            className={`${styles.shape} ${shape.label === s.label ? styles.shapeOn : ''}`}
            aria-pressed={shape.label === s.label}
            onClick={() => pickShape(s)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className={styles.cropArea}>
        <ReactCrop
          crop={crop}
          onChange={(_, percent) => setCrop(percent)}
          aspect={shape.aspect}
          minWidth={40}
          minHeight={40}
          keepSelection
          ruleOfThirds
          disabled={busy}
        >
          <img
            src={src}
            alt="Your photo, with the crop box"
            className={styles.cropImage}
            onLoad={(e) => setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          />
        </ReactCrop>
      </div>

      <div className={styles.cropActions}>
        <button type="button" className="button-glass glass" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="button-primary"
          onClick={() => crop && onApply({ x: crop.x, y: crop.y, width: crop.width, height: crop.height })}
          disabled={busy || !usable}
        >
          {busy ? 'Cropping…' : 'Apply crop'}
        </button>
      </div>
    </div>
  );
}
