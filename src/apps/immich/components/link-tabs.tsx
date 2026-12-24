'use client'

import { useLinkStatus } from 'next/link'
import { useLayoutEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'
import Link from './link'

/** Distance to the edge at which a tab counts as in view: beside the fade of `scroll-strip`. */
const EDGE = 32

/** A row of filters that are plain links, so the choice lives in the address. */
export function LinkTabs({
  label,
  tabs,
  current,
}: {
  label: string
  tabs: { value: string; title: string; href: string }[]
  current: string
}) {
  // The tab that was tapped, until its page is there or the navigation came to nothing.
  const [pending, setPending] = useState<string | null>(null)
  const shown = pending ?? current

  const strip = useRef<HTMLDivElement>(null)
  const placed = useRef(false)
  // Moves only the row itself; `scrollIntoView` would move the page as well.
  useLayoutEffect(() => {
    const row = strip.current
    const tab = row?.querySelector('[data-active]')
    if (!row || !tab) return
    const { left, right } = row.getBoundingClientRect()
    const box = tab.getBoundingClientRect()
    const before = box.left - left - EDGE
    const after = box.right - right + EDGE
    const by = before < 0 ? before : after > 0 ? Math.min(after, before) : 0
    // The first time it is just there; later it glides (`scroll-smooth`).
    if (by !== 0) row.scrollBy({ left: by, behavior: placed.current ? 'auto' : 'instant' })
    placed.current = true
  }, [shown])

  return (
    <nav aria-label={label} className="max-w-full min-w-0">
      {/* The padding holds the 44px touch areas; the margin takes it back. */}
      <div ref={strip} className="-my-1 scroll-strip scroll-smooth py-1">
        <ul className="flex w-max gap-1 rounded-[10px] bg-muted p-1">
          {tabs.map((tab) => (
            <li key={tab.value}>
              <Link
                href={tab.href}
                aria-current={tab.value === current ? 'page' : undefined}
                data-active={tab.value === shown || undefined}
                className={cn(
                  'relative flex h-8 items-center rounded-[6px] px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150 outline-none touch-target hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring',
                  tab.value === shown && 'bg-card text-foreground shadow-sm',
                )}
              >
                {tab.title}
                <PendingTab value={tab.value} onChange={setPending} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  )
}

/** Tells the row that the link around it is being opened. Next knows when that ends, also if it fails. */
function PendingTab({
  value,
  onChange,
}: {
  value: string
  onChange: (update: (tab: string | null) => string | null) => void
}) {
  const { pending } = useLinkStatus()
  useLayoutEffect(() => {
    if (!pending) return
    onChange(() => value)
    return () => onChange((tab) => (tab === value ? null : tab))
  }, [pending, value, onChange])
  return null
}
