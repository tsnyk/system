/**
 * Identity of the Devices app: circuit traces as the background motif, and a mark of a screen
 * and a phone joined by one trace. Original drawings, in `currentColor`.
 */

/** Circuit-board traces: right-angled runs with 45° bends, ending in round pads and vias. */
export function DevicesMotif({ className }: { className?: string }) {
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
        <pattern id="devices-motif-traces" width="240" height="240" patternUnits="userSpaceOnUse">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M0 36 H64 L84 56 H150 L170 36 H240" />
            <path d="M0 52 H52 L72 72 H118" />
            <path d="M24 240 V176 L44 156 V112" />
            <path d="M40 240 V184 L60 164 V132 L80 112 H104" />
            <path d="M150 56 V96 L170 116 H212 L232 136 V240" />
            <path d="M118 150 H160 L180 170 V200 L200 220 H240" />
            <path d="M0 220 H8" />
            <path d="M96 240 V214 L118 192 V150" />
            <path d="M216 104 V84 L240 60" />
          </g>
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="118" cy="72" r="4" />
            <circle cx="44" cy="108" r="4" />
            <circle cx="108" cy="112" r="4" />
            <circle cx="118" cy="146" r="4" />
            <circle cx="216" cy="108" r="3" />
            <circle cx="12" cy="220" r="4" />
          </g>
          <g fill="currentColor">
            <circle cx="84" cy="56" r="2" />
            <circle cx="170" cy="116" r="2" />
            <circle cx="180" cy="170" r="2" />
            <circle cx="60" cy="164" r="2" />
          </g>
          {/* A small chip, with its pins. */}
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <rect x="60" y="196" width="28" height="20" rx="3" />
            <path d="M66 196 V190 M74 196 V190 M82 196 V190 M66 216 V222 M74 216 V222 M82 216 V222" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#devices-motif-traces)" />
    </svg>
  )
}

/** A screen and a phone in front of it, joined by one trace with a pad. */
export function DevicesLogo({ className }: { className?: string }) {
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
      <path d="M13 15H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v2" />
      <path d="M7 19h6" />
      <rect x="15" y="11" width="6" height="10" rx="1.5" />
      <path d="M9 15v4" />
      <circle cx="8" cy="9.5" r="1.25" fill="currentColor" stroke="none" />
      <path d="M9.25 9.5H12l1.5-1.5" />
    </svg>
  )
}
