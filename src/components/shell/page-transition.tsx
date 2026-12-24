import type { ReactNode } from 'react'

/**
 * Brings a page in: it fades, rises a little and comes into focus. Used as `template.tsx`, which Next remounts when the page below it changes.
 * Templates nest, so only the innermost one animates. Loading placeholders wait a moment before
 * they appear, so they do not flash by for a fast page; the page fades in once it replaces them.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <div
      data-page=""
      className="flex flex-1 flex-col not-has-[[data-page],[data-loading]]:animate-page-in **:data-loading:animate-page **:data-loading:[animation-delay:300ms]"
    >
      {children}
    </div>
  )
}

/**
 * Brings a whole app in when you switch to it (or back to the dashboard). Used as
 * `src/app/(shell)/-/template.tsx`, whose child segment is the app, so Next remounts it only when
 * the app changes. The page inside still has its own transition.
 */
export function AppTransition({ children }: { children: ReactNode }) {
  return (
    <div data-app-transition="" className="flex flex-1 flex-col animate-app-in">
      {children}
    </div>
  )
}
