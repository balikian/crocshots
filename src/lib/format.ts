// Display helpers shared by server and client code.

export type VoteValue = 'croc' | 'not';

export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  const units: [number, string][] = [
    [60 * 60 * 24 * 365, 'year'],
    [60 * 60 * 24 * 30, 'month'],
    [60 * 60 * 24 * 7, 'week'],
    [60 * 60 * 24, 'day'],
    [60 * 60, 'hour'],
    [60, 'minute'],
  ];
  for (const [size, name] of units) {
    const n = Math.floor(seconds / size);
    if (n >= 1) return `${n} ${name}${n === 1 ? '' : 's'} ago`;
  }
  return 'just now';
}

export function byline(author: string, ago: string) {
  const name = author.trim() || 'Anonymous';
  return `by ${name} · ${ago}`;
}

export function crocPercent(croc: number, nots: number) {
  const total = croc + nots;
  return total ? Math.round((croc / total) * 100) : 0;
}

export function votesLabel(total: number) {
  return `${total.toLocaleString('en-US')} vote${total === 1 ? '' : 's'}`;
}

/** The line under the result bar, from the voter's point of view. */
export function verdictLine(croc: number, nots: number, yourVote: VoteValue | null) {
  const total = croc + nots;
  const pct = crocPercent(croc, nots);
  if (!yourVote) return pct >= 50 ? 'The crowd says Croc' : 'The crowd says Not';
  if (total <= 1) return 'First vote on this shot';
  const agree = yourVote === 'croc' ? pct : 100 - pct;
  return agree >= 50 ? `You're with ${agree}% of voters` : `Bold take. Only ${agree}% agree with you`;
}
