import { describe, expect, it } from 'vitest';
import { cropRect } from '@/lib/prepare-image';

describe('cropRect', () => {
  it('keeps the whole photo without a crop', () => {
    expect(cropRect(3000, 4000)).toEqual({ sx: 0, sy: 0, sw: 3000, sh: 4000 });
  });

  it('turns percentages into pixels of the full-size photo', () => {
    expect(cropRect(3000, 4000, { x: 10, y: 25, width: 50, height: 50 })).toEqual({ sx: 300, sy: 1000, sw: 1500, sh: 2000 });
  });

  it('never reaches past the photo edges', () => {
    const r = cropRect(1000, 1000, { x: 80, y: 90, width: 40, height: 30 });
    expect(r).toEqual({ sx: 800, sy: 900, sw: 200, sh: 100 });
    expect(r.sx + r.sw).toBeLessThanOrEqual(1000);
    expect(r.sy + r.sh).toBeLessThanOrEqual(1000);
  });

  it('clamps values outside 0–100', () => {
    expect(cropRect(1000, 500, { x: -5, y: -1, width: 120, height: 200 })).toEqual({ sx: 0, sy: 0, sw: 1000, sh: 500 });
  });
});
