/**
 * Identity of the Infrastructure app: rack units joined by a network topology as the background
 * motif, and a mark of a stacked server with a link. Original drawings, in `currentColor`.
 */

/** A server rack (units with drive bays and status lights) and nodes linked in a small mesh. */
export function InfrastructureMotif({ className }: { className?: string }) {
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
        <pattern
          id="infrastructure-motif-rack"
          width="280"
          height="260"
          patternUnits="userSpaceOnUse"
        >
          {/* A rack: rails and four units. */}
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M28 20 V200 M132 20 V200" />
            <rect x="36" y="30" width="88" height="30" rx="3" />
            <rect x="36" y="68" width="88" height="30" rx="3" />
            <rect x="36" y="106" width="88" height="44" rx="3" />
            <rect x="36" y="158" width="88" height="30" rx="3" />
            <path d="M46 38 v14 M54 38 v14 M62 38 v14 M70 38 v14" />
            <path d="M46 76 h40 M46 90 h28" />
            <path d="M46 116 h64 M46 128 h64 M46 140 h64" strokeDasharray="6 4" />
            <path d="M46 166 v14 M54 166 v14" />
          </g>
          <g fill="currentColor">
            <circle cx="112" cy="45" r="2.5" />
            <circle cx="104" cy="45" r="2.5" />
            <circle cx="112" cy="83" r="2.5" />
            <circle cx="112" cy="173" r="2.5" />
            <circle cx="104" cy="173" r="2.5" />
          </g>
          {/* A network: nodes and links. */}
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M132 83 H170 L200 54" />
            <path d="M200 54 L248 74 L232 128 L184 118 Z" />
            <path d="M200 54 L232 128 M184 118 L248 74" strokeOpacity="0.6" />
            <path d="M232 128 L246 196 M184 118 L170 210 M246 196 L170 210" />
            <path d="M132 173 H156 L170 210" />
          </g>
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="200" cy="54" r="7" />
            <circle cx="248" cy="74" r="5" />
            <circle cx="232" cy="128" r="7" />
            <circle cx="184" cy="118" r="5" />
            <circle cx="246" cy="196" r="5" />
            <rect x="162" y="204" width="16" height="12" rx="2" />
          </g>
          <g fill="currentColor">
            <circle cx="60" cy="236" r="2" />
            <circle cx="120" cy="236" r="2" />
            <circle cx="270" cy="20" r="2" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#infrastructure-motif-rack)" />
    </svg>
  )
}

/** Two rack units, one with status lights, and a link running out to a network node. */
export function InfrastructureLogo({ className }: { className?: string }) {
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
      <rect x="3" y="3" width="13" height="7" rx="1.5" />
      <rect x="3" y="14" width="13" height="7" rx="1.5" />
      <path d="M7 6.5h.01M10 6.5h.01M7 17.5h.01" />
      <path d="M16 6.5h2.5a1.5 1.5 0 0 1 1.5 1.5v4" />
      <circle cx="20" cy="15" r="2" />
    </svg>
  )
}
