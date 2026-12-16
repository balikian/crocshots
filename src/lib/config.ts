// Shared constants. Safe to import from client and server code.

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://crocshots.com';

export const PAGE_SIZE = 24;
export const HALL_OF_FAME_MIN_VOTES = 3;

export const CAPTION_MAX = 140;
export const AUTHOR_MAX = 40;

export const UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
export const UPLOAD_MIN_SIDE = 100;
export const UPLOAD_MAX_SIDE = 4096;
/** Longest side the browser scales a photo down to before upload. */
export const UPLOAD_TARGET_SIDE = 1600;

export const REPORT_REASONS = {
  no_crocs: 'No Crocs in this photo',
  no_permission: 'Posted without permission',
  offensive: 'Inappropriate or offensive',
  spam: 'Spam',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export function isReportReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && Object.hasOwn(REPORT_REASONS, value);
}

/** Rate limits: [max hits, window in seconds]. */
export const RATE_LIMITS = {
  upload: [12, 3600],
  vote: [900, 3600],
  report: [40, 3600],
  admin: [300, 900],
} as const satisfies Record<string, readonly [number, number]>;
