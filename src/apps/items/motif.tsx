/**
 * Identity of the Items app: split keyrings and swing tags as the background motif, and a mark
 * of a keyring holding a tag. Original drawings, in `currentColor`.
 */

/** Split keyrings with little charms, and collectible swing tags on loose strings. */
export function ItemsMotif({ className }: { className?: string }) {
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
        <pattern id="items-motif-rings" width="260" height="260" patternUnits="userSpaceOnUse">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* A split keyring: two turns of wire, slightly offset. */}
            <circle cx="56" cy="52" r="22" />
            <path d="M36 44 A22 22 0 0 1 72 34" />
            {/* Its chain and a star charm. */}
            <path d="M56 74 v8 M56 86 v8" />
            <path d="M56 100 l5 10 11 1.5 -8 7.5 2 11 -10 -5.5 -10 5.5 2 -11 -8 -7.5 11 -1.5 z" />

            {/* A swing tag on a string. */}
            <path d="M150 24 C 162 40, 170 44, 180 58" />
            <path d="M172 58 h30 l12 14 v52 a4 4 0 0 1 -4 4 h-46 a4 4 0 0 1 -4 -4 v-52 z" />
            <circle cx="187" cy="72" r="4" />
            <path d="M174 96 h28 M174 106 h20" />

            {/* A smaller ring with an acrylic charm. */}
            <circle cx="196" cy="186" r="14" />
            <path d="M196 200 v10" />
            <rect x="180" y="212" width="32" height="38" rx="9" />
            <circle cx="196" cy="231" r="7" />

            {/* A price tag, turned. */}
            <path d="M40 170 l38 -14 22 18 -10 34 -38 14 z" transform="rotate(-8 64 190)" />
            <circle cx="80" cy="176" r="3.5" />
            <path d="M68 192 l-16 6" />
          </g>
          <g fill="currentColor">
            <circle cx="120" cy="140" r="2" />
            <circle cx="236" cy="120" r="2" />
            <circle cx="20" cy="236" r="2" />
            <circle cx="130" cy="236" r="1.5" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#items-motif-rings)" />
    </svg>
  )
}

/** A keyring holding a collectible tag with a heart cut into it. */
export function ItemsLogo({ className }: { className?: string }) {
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
      <circle cx="7" cy="7" r="4" />
      <path d="M10 10l2 2" />
      <path d="M13 11h6a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z" />
      <path
        d="M16 19.5l-2.2-2.1a1.3 1.3 0 0 1 2.2-1.3 1.3 1.3 0 0 1 2.2 1.3z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  )
}
