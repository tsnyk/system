/**
 * The system's own identity: its mark (used when no icon is set on /-/customization) and the
 * background motif of the dashboard and the system pages. Both are original drawings in
 * `currentColor`, so they take the accent of wherever they are drawn.
 *
 * The mark: four modules of one system, three square and one round, the round one "switched on".
 * The motif: a quiet grid of sockets with a few modules wired together, like apps on one board.
 */

export function SystemLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="3" y="3" width="8" height="8" rx="2.5" fill="currentColor" />
      <rect x="13" y="3" width="8" height="8" rx="2.5" fill="currentColor" opacity="0.5" />
      <rect x="3" y="13" width="8" height="8" rx="2.5" fill="currentColor" opacity="0.5" />
      <circle cx="17" cy="17" r="4" stroke="currentColor" strokeWidth="2" />
      <circle cx="17" cy="17" r="1.25" fill="currentColor" />
    </svg>
  )
}

export function SystemMotif({ className }: { className?: string }) {
  return (
    <svg width="100%" height="100%" fill="none" aria-hidden="true" className={className}>
      <defs>
        <pattern id="system-motif-sockets" width="40" height="40" patternUnits="userSpaceOnUse">
          <circle cx="20" cy="20" r="1.4" fill="currentColor" />
        </pattern>
        {/* One 1200×800 board of modules, repeated, so the background can scroll without an end. */}
        <pattern id="system-motif-board" width="1200" height="800" patternUnits="userSpaceOnUse">
          <rect width="1200" height="800" fill="url(#system-motif-sockets)" opacity="0.55" />
          <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            {/* wires between modules, routed along the grid */}
            <path d="M940 140 V180 H1060" />
            <path d="M900 100 H820 V260 H780" />
            <path d="M1100 220 V340 H980" />
            <path d="M180 620 H300 V700" />
            <path d="M140 580 V500 H100" />
            <path d="M180 640 H400 V580 H460" />
          </g>
          <g stroke="currentColor" strokeWidth="2">
            {/* modules: rounded squares and one round "on" module per cluster */}
            <rect x="900" y="60" width="80" height="80" rx="22" />
            <rect x="1060" y="140" width="80" height="80" rx="22" />
            <rect x="700" y="220" width="80" height="80" rx="22" opacity="0.6" />
            <circle cx="940" cy="340" r="40" />
            <circle cx="940" cy="340" r="10" fill="currentColor" />
            <rect x="100" y="580" width="80" height="80" rx="22" />
            <rect x="20" y="460" width="80" height="80" rx="22" opacity="0.6" />
            <rect x="260" y="700" width="80" height="80" rx="22" opacity="0.6" />
            <circle cx="500" cy="580" r="40" />
            <circle cx="500" cy="580" r="10" fill="currentColor" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#system-motif-board)" />
    </svg>
  )
}
