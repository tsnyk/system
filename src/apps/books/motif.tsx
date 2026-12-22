/**
 * Identity of the Books app: a shelf of spines as the background motif, and a mark of an open
 * book with its page edges. Original drawings, in `currentColor`.
 */

/**
 * Rows of book spines on shelves: spines of different widths and heights, a few leaning, with
 * bands near the top and bottom, and the stacked page edges of a book lying flat.
 */
export function BooksMotif({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id="books-motif-shelf" width="280" height="160" patternUnits="userSpaceOnUse">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* The shelf board. */}
            <path d="M0 150 H280" />
            {/* Upright spines. */}
            <rect x="12" y="62" width="18" height="88" rx="2" />
            <path d="M12 74 H30 M12 138 H30" />
            <rect x="32" y="50" width="24" height="100" rx="2" />
            <path d="M32 64 H56 M32 68 H56 M32 134 H56" />
            <rect x="58" y="78" width="14" height="72" rx="2" />
            <rect x="74" y="58" width="20" height="92" rx="2" />
            <path d="M74 72 H94 M80 100 H88 M74 136 H94" />
            {/* One leaning on its neighbour. */}
            <path d="M98 150 L122 64 L138 68 L116 150" />
            <path d="M118 78 L134 82" />
            {/* A book lying flat, its page edges showing. */}
            <rect x="148" y="132" width="64" height="18" rx="2" />
            <path d="M152 137 H208 M152 141 H208 M152 145 H208" />
            <rect x="154" y="116" width="54" height="16" rx="2" />
            <path d="M158 121 H204 M158 125 H204" />
            {/* More spines. */}
            <rect x="220" y="56" width="22" height="94" rx="2" />
            <path d="M220 70 H242 M226 104 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0 M220 138 H242" />
            <rect x="244" y="70" width="16" height="80" rx="2" />
            <path d="M244 82 H260" />
            <rect x="262" y="60" width="18" height="90" rx="2" />
            {/* A bookmark ribbon hanging from the top of a spine. */}
            <path d="M44 50 V40 L48 44 L52 40 V50" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#books-motif-shelf)" />
    </svg>
  )
}

/** An open book seen from the top: two pages, their stacked edges, and a ribbon. */
export function BooksLogo({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 7c-1.8-1.5-4.5-2.2-8-2v12c3.5-.2 6.2.5 8 2 1.8-1.5 4.5-2.2 8-2V5c-3.5-.2-6.2.5-8 2Z" />
      <path d="M12 7v12" />
      <path d="M2 8v11c4-.2 7.3.6 10 2 2.7-1.4 6-2.2 10-2V8" />
      <path d="M15.5 6.3V11l1.25-1 1.25 1V5.6" />
    </svg>
  )
}
