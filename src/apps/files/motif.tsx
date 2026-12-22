/**
 * Identity of the Files app: tabbed folders and dog-eared sheets filed in rows as the background
 * motif, and a mark of an open folder holding one sheet. Original drawings, in `currentColor`.
 */

/** Folder tabs and sheets with a folded corner, staggered like a filing drawer seen from above. */
export function FilesMotif({ className }: { className?: string }) {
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
        <pattern id="files-motif-drawer" width="220" height="200" patternUnits="userSpaceOnUse">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* A folder: tab on the left, body below. */}
            <path d="M16 40 V26 a4 4 0 0 1 4 -4 H44 l8 8 H84 a4 4 0 0 1 4 4 V40" />
            <rect x="12" y="40" width="80" height="50" rx="6" />
            {/* A sheet with its corner folded, lines of text. */}
            <path d="M128 18 H164 L180 34 V88 a4 4 0 0 1 -4 4 H128 a4 4 0 0 1 -4 -4 V22 a4 4 0 0 1 4 -4 Z" />
            <path d="M164 18 V30 a4 4 0 0 0 4 4 H180" />
            <path d="M134 50 H170 M134 60 H166 M134 70 H158" />
            {/* Second row, shifted by half a step. */}
            <path d="M126 140 V126 a4 4 0 0 1 4 -4 H150 l8 8 H196 a4 4 0 0 1 4 4 V140" />
            <rect x="122" y="140" width="82" height="46" rx="6" />
            <path d="M30 120 H62 L76 134 V180 a4 4 0 0 1 -4 4 H30 a4 4 0 0 1 -4 -4 V124 a4 4 0 0 1 4 -4 Z" />
            <path d="M62 120 V130 a4 4 0 0 0 4 4 H76" />
            <path d="M36 150 H66 M36 160 H60" />
          </g>
          <g fill="currentColor">
            <circle cx="104" cy="104" r="2" />
            <circle cx="208" cy="100" r="2" />
            <circle cx="104" cy="196" r="2" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#files-motif-drawer)" />
    </svg>
  )
}

/** An open folder with one dog-eared sheet standing in it. */
export function FilesLogo({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* The sheet, standing in the folder. */}
      <path d="M8 12 V4.5 A1.5 1.5 0 0 1 9.5 3 H14 L17 6 V12" />
      <path d="M14 3 V6 H17" />
      {/* Back of the folder, with its tab. */}
      <path d="M3 12 V8.5 A1.5 1.5 0 0 1 4.5 7 H6" />
      <path d="M18.5 9 H19.5 A1.5 1.5 0 0 1 21 10.5 V12" />
      {/* Front of the folder. */}
      <path d="M3 12 H21 V18.5 A2.5 2.5 0 0 1 18.5 21 H5.5 A2.5 2.5 0 0 1 3 18.5 Z" />
    </svg>
  )
}
