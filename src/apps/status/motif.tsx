/**
 * Identity of the Status app: pulse lines and echo rings as the background motif, and a mark of a
 * heartbeat inside an open ring. Original drawings, in `currentColor`.
 */

/** Quiet lines that beat now and then, and rings that spread from a point that was asked. */
export function StatusMotif({ className }: { className?: string }) {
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
        <pattern id="status-motif-pulse" width="280" height="240" patternUnits="userSpaceOnUse">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M0 44 H70 L78 32 L90 64 L104 16 L114 52 L120 44 H280" />
            <path d="M0 124 H176 L184 114 L196 140 L208 100 L218 130 L224 124 H280" />
            <path d="M0 204 H40 L47 195 L57 216 L67 184 L75 208 L80 204 H280" />
          </g>
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="216" cy="44" r="5" />
            <path d="M205 33 A15.5 15.5 0 0 0 205 55 M227 33 A15.5 15.5 0 0 1 227 55" />
            <path d="M197 25 A27 27 0 0 0 197 63 M235 25 A27 27 0 0 1 235 63" />
            <circle cx="72" cy="124" r="4" />
            <path d="M63 115 A12.7 12.7 0 0 0 63 133 M81 115 A12.7 12.7 0 0 1 81 133" />
            <circle cx="180" cy="204" r="4" />
            <path d="M171 195 A12.7 12.7 0 0 0 171 213 M189 195 A12.7 12.7 0 0 1 189 213" />
          </g>
          <g fill="currentColor">
            <circle cx="216" cy="44" r="2" />
            <circle cx="140" cy="84" r="1.5" />
            <circle cx="24" cy="84" r="1.5" />
            <circle cx="256" cy="164" r="1.5" />
            <circle cx="120" cy="164" r="1.5" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#status-motif-pulse)" />
    </svg>
  )
}

/** A heartbeat that runs through an open ring. */
export function StatusLogo({ className }: { className?: string }) {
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
      <path d="M4.2 8.5a8.6 8.6 0 0 1 15.6 0" />
      <path d="M19.8 15.5a8.6 8.6 0 0 1-15.6 0" />
      <path d="M2.5 12h5l2-4 4 8 2-4h6" />
    </svg>
  )
}
