import type { ReactNode } from 'react'

/**
 * Fades a page in. Used as `template.tsx`, which Next remounts when the page below it changes.
 * Templates nest, so only the innermost one animates. Loading placeholders just appear; the page
 * fades in once it replaces them.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <div
      data-page=""
      className="flex flex-1 flex-col not-has-[[data-page],[data-loading]]:animate-page"
    >
      {children}
    </div>
  )
}
