import { describe, expect, it } from 'vitest';
import { shotIdFrom } from '@/lib/shot-id';

describe('shotIdFrom', () => {
  it('reads a page link, with or without extras', () => {
    expect(shotIdFrom('https://crocshots.com/p/OcQKMIxDDd9s')).toBe('OcQKMIxDDd9s');
    expect(shotIdFrom('  crocshots.com/p/OcQKMIxDDd9s/  ')).toBe('OcQKMIxDDd9s');
    expect(shotIdFrom('https://www.crocshots.com/p/Oc-QKMIx_Dd9?utm_source=ig')).toBe('Oc-QKMIx_Dd9');
    expect(shotIdFrom('https://crocshots.com/p/OcQKMIxDDd9s/story.jpg')).toBe('OcQKMIxDDd9s');
  });

  it('reads a photo file link and a bare id', () => {
    expect(shotIdFrom('https://x.supabase.co/storage/v1/object/public/crocshots/OcQKMIxDDd9s.webp')).toBe('OcQKMIxDDd9s');
    expect(shotIdFrom('OcQKMIxDDd9s')).toBe('OcQKMIxDDd9s');
  });

  it('refuses anything else', () => {
    expect(shotIdFrom('')).toBeNull();
    expect(shotIdFrom('hello')).toBeNull();
    expect(shotIdFrom('https://crocshots.com/p/tooShort')).toBeNull();
    expect(shotIdFrom('https://crocshots.com/p/OcQKMIxDDd9sX')).toBeNull();
    expect(shotIdFrom('OcQKMIxDDd9s OcQKMIxDDd9s')).toBeNull();
  });
});
