import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** The next tab is on its way: LinkTabs already marks it, but the page is still the old one. */
const DIM =
  '[nav:has([data-active]:not([aria-current]))~&]:opacity-60 [nav:has([data-active]:not([aria-current]))~&]:[transition-delay:200ms]'

/**
 * The place below a row of LinkTabs (put it right beside them). It stays while the tab changes, and
 * the old content dims a little when the new one takes a moment.
 */
export function TabArea({ children }: { children: ReactNode }) {
  return (
    <div className={cn('flex min-w-0 flex-1 flex-col transition-opacity duration-200', DIM)}>
      {children}
    </div>
  )
}

/** What one tab shows. It fades in as a whole: the cards in it do not come in one by one. */
export function TabFade({ children }: { children: ReactNode }) {
  return (
    <div
      data-tab=""
      className="flex min-w-0 flex-1 animate-page flex-col gap-6 [&_.stagger>*]:animate-none"
    >
      {children}
    </div>
  )
}

/** Both, for tabs that live in the query string of one page. `tab` is the current one. */
export function TabContent({ tab, children }: { tab: string; children: ReactNode }) {
  return (
    <TabArea>
      <TabFade key={tab}>{children}</TabFade>
    </TabArea>
  )
}

/** Stands in for the first tab, but only when it is slow. */
export function TabLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="flex animate-page flex-col gap-6 [animation-delay:300ms]"
    >
      <div className="flex min-h-10 items-center">
        <Skeleton className="h-4 w-72 max-w-[70vw]" />
      </div>
      <Skeleton className="h-80 w-full rounded-[18px]" />
    </div>
  )
}
