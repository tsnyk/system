/**
 * Identity of the Wishlist app: gifts, ribbons and hearts as the background motif, and a gift with a
 * heart for a bow as the mark. Original drawings, in `currentColor`.
 */

/** Wrapped gifts and hearts below a long ribbon, with small stars. */
export function WishlistMotif({ className }: { className?: string }) {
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
        <pattern id="wishlist-motif-gifts" width="240" height="240" patternUnits="userSpaceOnUse">
          <g
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* A ribbon that runs on into the next tile. */}
            <path d="M0 22 C40 2 80 2 120 22 S200 42 240 22" />
            <path d="M0 30 C40 10 80 10 120 30 S200 50 240 30" />
            {/* A tall gift: lid, box, ribbon and bow. */}
            <rect x="28" y="80" width="64" height="14" rx="3" />
            <path d="M33 94 V130 a4 4 0 0 0 4 4 H83 a4 4 0 0 0 4 -4 V94" />
            <path d="M55 80 V134 M65 80 V134" />
            <path d="M60 80 C46 80 36 72 40 64 C44 57 57 65 60 80 C63 65 76 57 80 64 C84 72 74 80 60 80 Z" />
            {/* A flat one, its ribbon off the middle. */}
            <rect x="140" y="184" width="76" height="32" rx="4" />
            <path d="M160 184 V216 M168 184 V216 M140 200 H160 M168 200 H216" />
            <path d="M164 184 C152 184 144 178 147 171 C151 165 161 172 164 184 C167 172 177 165 181 171 C184 178 176 184 164 184 Z" />
            {/* Hearts, one of them small. */}
            <path d="M174 122 C156 111 148 101 151 90 C155 79 169 80 174 91 C179 80 193 79 197 90 C200 101 192 111 174 122 Z" />
            <path d="M52 206 C42 200 38 194 40 188 C42 182 50 182 52 189 C54 182 62 182 64 188 C66 194 62 200 52 206 Z" />
          </g>
          <g fill="currentColor">
            <path d="M122 82 L124 88 L130 90 L124 92 L122 98 L120 92 L114 90 L120 88 Z" />
            <path d="M216 142 L217.5 146.5 L222 148 L217.5 149.5 L216 154 L214.5 149.5 L210 148 L214.5 146.5 Z" />
            <path d="M102 178 L103.5 182.5 L108 184 L103.5 185.5 L102 190 L100.5 185.5 L96 184 L100.5 182.5 Z" />
            <circle cx="222" cy="76" r="2" />
            <circle cx="14" cy="160" r="2" />
            <circle cx="110" cy="216" r="2" />
            <circle cx="136" cy="140" r="2" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#wishlist-motif-gifts)" />
    </svg>
  )
}

/** A wrapped gift, its bow a heart. */
export function WishlistLogo({ className }: { className?: string }) {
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
      <path d="M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z" />
      <path d="M12 11v10" />
      <path
        d="M12 11C8.4 9 6.5 7 6.5 4.7 6.5 3 7.8 1.8 9.3 1.8c1.2 0 2.2.7 2.7 1.8.5-1.1 1.5-1.8 2.7-1.8 1.5 0 2.8 1.2 2.8 2.9 0 2.3-1.9 4.3-5.5 6.3z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  )
}
