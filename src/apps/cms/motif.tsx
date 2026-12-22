/**
 * Identity of the CMS app: columns of set type as the background motif, and a mark of a pen
 * nib over a line of text. Original drawings, in `currentColor`.
 */

/**
 * A page of typeset columns: a headline bar, ragged lines of text of different lengths,
 * paragraph breaks, an image block with a caption, and proofreading marks in the margin.
 */
export function CmsMotif({ className }: { className?: string }) {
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
        <pattern id="cms-motif-columns" width="300" height="220" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            {/* Column one: headline, then text. */}
            <path d="M20 28 H112" strokeWidth="5" />
            <path d="M20 46 H120 M20 58 H116 M20 70 H120 M20 82 H98" />
            <path d="M28 102 H120 M20 114 H118 M20 126 H120 M20 138 H84" />
            <path d="M28 158 H120 M20 170 H112 M20 182 H120 M20 194 H64" />
            {/* Column two: an image block with its caption, then text. */}
            <rect x="150" y="22" width="100" height="56" rx="4" />
            <path d="M156 70 L180 48 L198 64 L212 52 L244 72" strokeLinejoin="round" />
            <circle cx="230" cy="36" r="5" />
            <path d="M150 90 H220" strokeDasharray="2 4" />
            <path d="M158 110 H250 M150 122 H246 M150 134 H250 M150 146 H200" />
            <path d="M158 166 H250 M150 178 H238 M150 190 H250 M150 202 H118" />
            {/* Proofreading marks in the margin: an insert caret and a paragraph sign. */}
            <path d="M270 62 L276 52 L282 62" strokeLinejoin="round" />
            <path d="M278 120 V140 M284 120 V140 M284 120 H276 a5 5 0 0 0 0 10 H278" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#cms-motif-columns)" />
    </svg>
  )
}

/** A pen nib writing a line of text. */
export function CmsLogo({ className }: { className?: string }) {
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
      <path d="M14.5 3.5 20.5 9.5 14 13l-3.5 1 1-3.5Z" />
      <path d="M10.5 14 15 9.5" />
      <circle cx="15.75" cy="8.25" r="0.75" fill="currentColor" stroke="none" />
      <path d="M3 21h18" />
      <path d="M3 17h4" />
    </svg>
  )
}
