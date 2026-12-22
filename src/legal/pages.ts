/** Public pages about the system itself. Also linked from the sidebar and the sign-in screen. */
export const LEGAL_PAGES = [
  { title: 'Terms', href: '/terms' },
  { title: 'Privacy', href: '/privacy-policies' },
  { title: 'Credits', href: '/credits' },
] as const

/** Shown on the terms and privacy pages; change it whenever their text changes. */
export const LEGAL_UPDATED = '22 December 2026'
