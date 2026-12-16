import { describe, expect, it } from 'vitest';
import { crocPercent, timeAgo, verdictLine } from '@/lib/format';
import { wilson } from '@/lib/wilson';

describe('wilson', () => {
  it('is 0 with no votes', () => {
    expect(wilson(0, 0)).toBe(0);
  });

  it('ranks 40 of 42 above a single Croc vote', () => {
    expect(wilson(40, 42)).toBeGreaterThan(wilson(1, 1));
  });

  it('matches known values', () => {
    expect(wilson(1, 1)).toBeCloseTo(0.2065, 4);
    expect(wilson(40, 42)).toBeCloseTo(0.8421, 4);
    expect(wilson(0, 10)).toBeCloseTo(0, 6);
  });

  it('grows with more agreeing votes at the same share', () => {
    expect(wilson(90, 100)).toBeGreaterThan(wilson(9, 10));
  });
});

describe('format', () => {
  it('rounds the Croc share', () => {
    expect(crocPercent(71, 29)).toBe(71);
    expect(crocPercent(2, 1)).toBe(67);
    expect(crocPercent(0, 0)).toBe(0);
  });

  it('words the verdict from the voter’s side', () => {
    expect(verdictLine(94, 38, 'croc')).toBe("You're with 71% of voters");
    expect(verdictLine(94, 38, 'not')).toBe('Bold take. Only 29% agree with you');
    expect(verdictLine(1, 0, 'croc')).toBe('First vote on this shot');
  });

  it('says how long ago', () => {
    const now = Date.parse('2026-12-15T12:00:00Z');
    expect(timeAgo('2026-12-15T11:59:30Z', now)).toBe('just now');
    expect(timeAgo('2026-12-15T10:00:00Z', now)).toBe('2 hours ago');
    expect(timeAgo('2026-12-14T12:00:00Z', now)).toBe('1 day ago');
  });
});
