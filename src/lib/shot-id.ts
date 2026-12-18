// Safe to import from client and server code.

const ID = '[A-Za-z0-9_-]{12}';

/**
 * The shot id in whatever the admin pasted: a page link
 * (crocshots.com/p/abc…), a share-card or photo file link, or the bare id.
 * Null if there isn't one.
 */
export function shotIdFrom(input: string): string | null {
  const text = input.trim();
  const match =
    text.match(new RegExp(`/p/(${ID})(?![A-Za-z0-9_-])`)) ??
    text.match(new RegExp(`(?:^|/)(${ID})\\.(?:webp|jpe?g)(?:[?#]|$)`)) ??
    text.match(new RegExp(`^(${ID})$`));
  return match ? match[1] : null;
}
