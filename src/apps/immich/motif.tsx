/**
 * Identity of the Immich app: strips of film and the blades of a lens aperture as the background
 * motif, and an aperture as the mark. Original drawings, in `currentColor`; not Immich's logo.
 */

/** A strip of film with its sprocket holes, crossed by two half-open apertures. */
export function ImmichMotif({ className }: { className?: string }) {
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
        <pattern id="immich-motif-film" width="280" height="280" patternUnits="userSpaceOnUse">
          {/* Film strip: edges, sprocket holes and three frames. */}
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M0 24 H280 M0 92 H280" />
            <rect x="12" y="38" width="64" height="40" rx="4" />
            <rect x="106" y="38" width="64" height="40" rx="4" />
            <rect x="200" y="38" width="64" height="40" rx="4" />
          </g>
          <g fill="currentColor">
            {Array.from({ length: 14 }, (_, i) => (
              <g key={i}>
                <rect x={6 + i * 20} y="28" width="8" height="6" rx="1.5" />
                <rect x={6 + i * 20} y="82" width="8" height="6" rx="1.5" />
              </g>
            ))}
          </g>
          {/* A large aperture, its six blades leaving a hexagonal opening. */}
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="196" cy="196" r="44" />
            <path d="M210.8 198.6 L201.1 210.1 L186.4 207.5 L181.2 193.4 L190.9 181.9 L205.6 184.5 Z" />
            <path d="M210.8 198.6 L233 172.1 M201.1 210.1 L235.1 216.1 M186.4 207.5 L198.2 239.9 M181.2 193.4 L159 219.9 M190.9 181.9 L156.9 175.9 M205.6 184.5 L193.8 152.1" />
          </g>
          {/* A small one, nearly closed. */}
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="64" cy="206" r="24" />
            <path d="M71.3 209.4 L64.7 214 L57.4 210.6 L56.7 202.6 L63.3 198 L70.6 201.4 Z" />
            <path d="M71.3 209.4 L86.8 198.5 M64.7 214 L81.9 222 M57.4 210.6 L59.1 229.5 M56.7 202.6 L41.2 213.5 M63.3 198 L46.1 190 M70.6 201.4 L68.9 182.5" />
          </g>
          {/* A print's corner mounts, as if a photo had been lifted off the page. */}
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M118 140 H140 M118 140 V162" />
            <path d="M118 140 L140 162" opacity="0.6" />
            <path d="M262 266 H240 M262 266 V244" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#immich-motif-film)" />
    </svg>
  )
}

/** An aperture: a ring and six blades around a hexagonal opening. */
export function ImmichLogo({ className }: { className?: string }) {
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
      <circle cx="12" cy="12" r="10" />
      <path d="M16 12 L14 15.5 L10 15.5 L8 12 L10 8.5 L14 8.5 Z" />
      <path d="M16 12 L19.7 5.6 M14 15.5 L21.4 15.5 M10 15.5 L13.7 21.9 M8 12 L4.3 18.4 M10 8.5 L2.6 8.5 M14 8.5 L10.3 2.1" />
    </svg>
  )
}
