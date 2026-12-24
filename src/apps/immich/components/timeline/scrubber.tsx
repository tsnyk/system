'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

import { monthLabel } from '../../format'
import type { TimeBucket } from '../../types'

export const MONTH_ATTRIBUTE = 'data-month'

/** Where each month starts on the bar (0 to 1). Months with more photos take more of it. */
export function monthPositions(buckets: TimeBucket[]): number[] {
  // A little for every month, so that small ones can still be hit.
  const weights = buckets.map(({ count }) => count + 4)
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1
  let before = 0
  return weights.map((weight) => {
    const start = before / total
    before += weight
    return start
  })
}

/** The month at this place on the bar. */
export function monthAt(positions: number[], part: number): number {
  let index = positions.length - 1
  while (index > 0 && positions[index] > part) index--
  return Math.max(0, index)
}

/** The bar at the right edge: drag through the years, or use the arrow keys month by month. */
export function Scrubber({
  buckets,
  onJump,
}: {
  buckets: TimeBucket[]
  onJump: (timeBucket: string) => void
}) {
  const bar = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(0)
  const [dragging, setDragging] = useState<number | null>(null)
  const positions = useMemo(() => monthPositions(buckets), [buckets])

  // The month under the top bar, wherever the scrolling happens.
  useEffect(() => {
    let frame = 0
    const look = () => {
      frame = 0
      const sections = document.querySelectorAll<HTMLElement>(`[${MONTH_ATTRIBUTE}]`)
      let found = 0
      sections.forEach((section) => {
        if (section.getBoundingClientRect().top > 160) return
        const index = buckets.findIndex((b) => b.timeBucket === section.dataset.month)
        if (index >= 0) found = index
      })
      setCurrent(found)
    }
    const onScroll = () => (frame ||= requestAnimationFrame(look))
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [buckets])

  const years = useMemo(() => {
    const labels: { year: string; at: number }[] = []
    buckets.forEach(({ timeBucket }, i) => {
      const year = timeBucket.slice(0, 4)
      if (labels.some((label) => label.year === year)) return
      const last = labels.at(-1)
      // Years that would lie on each other are left out.
      if (last && positions[i] - last.at < 0.045) return
      labels.push({ year, at: positions[i] })
    })
    return labels
  }, [buckets, positions])

  const jump = (index: number) => {
    const to = Math.min(buckets.length - 1, Math.max(0, index))
    setCurrent(to)
    onJump(buckets[to].timeBucket)
  }
  const follow = (event: React.PointerEvent) => {
    const box = bar.current!.getBoundingClientRect()
    const index = monthAt(
      positions,
      Math.min(1, Math.max(0, (event.clientY - box.top) / box.height)),
    )
    if (index === dragging) return
    setDragging(index)
    jump(index)
  }

  const shown = dragging ?? current
  const label = monthLabel(buckets[shown]?.timeBucket ?? '')
  return (
    <div
      ref={bar}
      role="slider"
      tabIndex={0}
      aria-label="Move through the months"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={buckets.length - 1}
      aria-valuenow={shown}
      aria-valuetext={label}
      className="group/scrubber fixed top-[calc(var(--safe-top)+var(--bar-top,5rem)+5rem)] right-[var(--safe-right)] bottom-[calc(var(--safe-bottom)+var(--bar-bottom,0rem)+5.5rem)] z-20 w-6 cursor-ns-resize touch-none rounded-l-lg outline-none select-none focus-visible:ring-3 focus-visible:ring-ring pointer-coarse:w-8"
      onPointerDown={(event) => {
        event.preventDefault()
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        follow(event)
      }}
      onPointerMove={(event) => dragging !== null && follow(event)}
      onPointerUp={() => setDragging(null)}
      onPointerCancel={() => setDragging(null)}
      onKeyDown={(event) => {
        const to = {
          ArrowDown: current + 1,
          ArrowUp: current - 1,
          PageDown: current + 12,
          PageUp: current - 12,
          Home: 0,
          End: buckets.length - 1,
        }[event.key]
        if (to === undefined) return
        event.preventDefault()
        jump(to)
      }}
    >
      {years.map(({ year, at }) => (
        <span
          key={year}
          aria-hidden
          className="pointer-events-none absolute right-0.5 text-[10px] leading-none font-medium text-muted-foreground tabular-nums opacity-80"
          style={{ top: `${at * 100}%` }}
        >
          <span className="pointer-coarse:hidden">{year}</span>
          <span className="pointer-fine:hidden">’{year.slice(2)}</span>
        </span>
      ))}
      <span
        aria-hidden
        className="pointer-events-none absolute right-0 h-0.5 w-5 rounded-full bg-primary"
        style={{ top: `${(positions[shown] ?? 0) * 100}%` }}
      />
      <span
        aria-hidden
        className={cn(
          'glass pointer-events-none absolute right-9 -translate-y-1/2 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-opacity duration-150',
          dragging === null ? 'opacity-0 group-focus-visible/scrubber:opacity-100' : 'opacity-100',
        )}
        style={{ top: `${(positions[shown] ?? 0) * 100}%` }}
      >
        {label}
      </span>
    </div>
  )
}
