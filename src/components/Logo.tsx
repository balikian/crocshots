import { useId } from 'react';

/**
 * The clog mark from design/logo/crocshots-mark.svg, inlined so it takes the
 * surrounding text color (currentColor). Each instance gets its own mask id,
 * because hidden routes can stay in the DOM next to the visible one.
 */
export function LogoMark({ width = 40, title }: { width?: number; title?: string }) {
  const maskId = `cs-holes-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const height = (width * 40) / 64;
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 40"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <mask id={maskId}>
          <rect width="64" height="40" fill="#fff" />
          <g fill="#000">
            <circle cx="35" cy="16" r="2" />
            <circle cx="41.5" cy="13.2" r="2" />
            <circle cx="48" cy="14.2" r="2" />
            <circle cx="38.5" cy="22" r="2" />
            <circle cx="45" cy="20.5" r="2" />
            <circle cx="51.5" cy="21.8" r="2" />
            <circle cx="17" cy="24" r="2.2" />
          </g>
          <path d="M3 29.5 H61" stroke="#000" strokeWidth="2.2" />
          <path
            d="M16.5 24 C11 23 7 25 5.5 29.5"
            fill="none"
            stroke="#000"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </mask>
      </defs>
      <path
        mask={`url(#${maskId})`}
        fill="currentColor"
        d="M7 35 C3.5 35 2.5 32 3 28.5 L4 20.5 C4.4 18.3 6 17.6 8.2 18.2 C12 19.2 16 21.8 20 21.6 C24.5 21.4 27.5 12.5 38 9.4 C50 6 61 13 61 25 C61 31 58 35 52 35 Z"
      />
    </svg>
  );
}
