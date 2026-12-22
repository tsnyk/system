/**
 * Identity of the Finance app: ruled ledger lines with stacks of coins as the background motif,
 * and a mark of a coin over a ledger page. Original drawings, in `currentColor`.
 */

/** Ruled ledger pages (lines, a margin rule, ticked entries) with coin stacks between them. */
export function FinanceMotif({ className }: { className?: string }) {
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
        <pattern id="finance-motif-ledger" width="280" height="240" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            {/* Ledger rules, with a double margin rule and amount columns. */}
            <path d="M0 30 H280 M0 60 H280 M0 90 H280 M0 120 H280" strokeOpacity="0.6" />
            <path d="M44 16 V134 M50 16 V134" />
            <path d="M196 16 V134" strokeDasharray="2 5" />
            {/* Entries: a short written line and a figure. */}
            <path d="M62 24 h70 M210 24 h44" />
            <path d="M62 54 h46 M222 54 h32" />
            <path d="M62 84 h88 M214 84 h40" />
            <path d="M62 114 h56" />
            <path d="M214 112 h40 M214 116 h40" />
            {/* A tick against one entry. */}
            <path d="M18 50 l5 5 9 -11" />
          </g>
          {/* Stacks of coins, seen from the side. */}
          <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <ellipse cx="66" cy="168" rx="22" ry="6" />
            <path d="M44 168 v10 a22 6 0 0 0 44 0 v-10" />
            <path d="M44 178 v10 a22 6 0 0 0 44 0 v-10" />
            <path d="M44 188 v10 a22 6 0 0 0 44 0 v-10" />
            <ellipse cx="128" cy="200" rx="22" ry="6" />
            <path d="M106 200 v10 a22 6 0 0 0 44 0 v-10" />
            {/* A coin face on. */}
            <circle cx="214" cy="190" r="24" />
            <circle cx="214" cy="190" r="17" strokeDasharray="1.5 4" />
            <path d="M214 178 v24 M208 184 h9 a3 3 0 0 1 0 6 h-6 a3 3 0 0 0 0 6 h9" />
          </g>
          <g fill="currentColor">
            <circle cx="160" cy="150" r="2" />
            <circle cx="20" cy="220" r="2" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#finance-motif-ledger)" />
    </svg>
  )
}

/** A coin resting on the corner of a ruled ledger page. */
export function FinanceLogo({ className }: { className?: string }) {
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
      <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" />
      <path d="M7 8h5M7 12h3M7 16h3" />
      <circle cx="17" cy="15" r="5" />
      <path d="M17 12.5v5" />
    </svg>
  )
}
