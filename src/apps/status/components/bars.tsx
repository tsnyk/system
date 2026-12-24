'use client'

import { useState } from 'react'

import { cn } from '@/lib/utils'

import { formatLatency, formatMinutes, formatShare, STATUS } from '../labels'
import type { Beat, DayHistory } from '../types'

/** One bar. Every state has a shape of its own, so colour is never the only sign. */
export interface Bar {
  key: string
  /** what it is, such as the day */
  when: string
  /** what happened then */
  what: string
  shape: 'up' | 'down' | 'pending' | 'maintenance' | 'none' | { down: number }
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

export function dayBar({ day: date, uptime, downMinutes }: DayHistory): Bar {
  const failed = downMinutes > 0 || (uptime !== null && uptime < 1)
  return {
    key: date,
    when: day.format(new Date(`${date}T00:00:00Z`)),
    what:
      uptime === null
        ? 'no data'
        : failed
          ? `${formatShare(uptime)} up, down for ${formatMinutes(downMinutes)}`
          : 'up all day',
    shape: uptime === null ? 'none' : failed ? { down: 1 - uptime } : 'up',
  }
}

/** `when` is written by the caller: the server does not know the visitor's time zone. */
export const beatBar = (beat: Beat, when: string): Bar => ({
  key: beat.at,
  when,
  what: [
    STATUS[beat.status].label,
    beat.latencyMs !== null && beat.status !== 'down' ? formatLatency(beat.latencyMs) : null,
  ]
    .filter(Boolean)
    .join(', '),
  shape: beat.status,
})

/** Of 100, so that a bar of any height looks the same. The gap keeps the two parts apart. */
const GAP = 8

function Shape({ x, shape }: { x: number; shape: Bar['shape'] }) {
  const part = (y: number, height: number, className: string) => (
    <rect x={x + 0.14} y={y} width={0.72} height={height} className={className} />
  )
  if (shape === 'up') return part(0, 100, 'fill-(--bar-up)')
  if (shape === 'none') return part(80, 20, 'fill-muted-foreground/35')
  if (shape === 'pending') return part(50, 50, 'fill-warning')
  if (shape === 'maintenance') {
    return (
      <>
        {part(0, 24, 'fill-muted-foreground/70')}
        {part(38, 24, 'fill-muted-foreground/70')}
        {part(76, 24, 'fill-muted-foreground/70')}
      </>
    )
  }
  if (shape === 'down') return part(0, 100, 'fill-destructive')
  // A day that was partly down: red from the bottom, and even a minute of it can be seen.
  const down = Math.min(Math.max(shape.down * 100, 24), 100)
  if (down > 100 - GAP * 2) return part(0, 100, 'fill-destructive')
  return (
    <>
      {part(0, 100 - down - GAP, 'fill-(--bar-up)')}
      {part(100 - down, down, 'fill-destructive')}
    </>
  )
}

/**
 * A row of bars, oldest first. Point at one, tap it, or focus the row and use the arrow keys: the
 * line below says what it stands for.
 */
export function Bars({
  label,
  bars,
  from,
  to,
  className,
}: {
  label: string
  bars: Bar[]
  /** Written below both ends while nothing is picked. */
  from: string
  to: string
  className?: string
}) {
  const [picked, setPicked] = useState<number | null>(null)
  if (bars.length === 0) return null
  const last = bars.length - 1
  const index = Math.min(picked ?? last, last)
  const bar = bars[index]

  const pickAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width === 0) return
    const at = Math.floor(((event.clientX - box.left) / box.width) * bars.length)
    setPicked(Math.min(Math.max(at, 0), last))
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageDown: index - 7,
      PageUp: index + 7,
      Home: 0,
      End: last,
    }
    if (event.key === 'Escape') setPicked(null)
    if (!(event.key in steps)) return
    event.preventDefault()
    setPicked(Math.min(Math.max(steps[event.key], 0), last))
  }

  return (
    <div className="grid min-w-0 gap-1.5 [--bar-up:var(--color-emerald-600)] dark:[--bar-up:var(--color-emerald-500)]">
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${label}. Use the arrow keys to read single bars.`}
        aria-valuemin={1}
        aria-valuemax={bars.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${bar.when}: ${bar.what}`}
        className={cn(
          'relative h-8 touch-pan-y rounded-sm outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50',
          className,
        )}
        onPointerDown={pickAt}
        onPointerMove={pickAt}
        onPointerLeave={(event) => {
          // After a tap the text stays until something else is tapped.
          if (event.pointerType !== 'touch') setPicked(null)
        }}
        onFocus={() => setPicked((old) => old ?? last)}
        onBlur={() => setPicked(null)}
        onKeyDown={onKeyDown}
      >
        <svg
          aria-hidden
          viewBox={`0 0 ${bars.length} 100`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
        >
          {picked !== null && (
            <rect x={index} width={1} height={100} className="fill-foreground/25" />
          )}
          {bars.map(({ key, shape }, at) => (
            <Shape key={key} x={at} shape={shape} />
          ))}
        </svg>
      </div>
      <p
        aria-hidden
        className="flex h-4 justify-between gap-2 text-xs leading-4 text-muted-foreground"
      >
        {picked === null ? (
          <>
            <span>{from}</span>
            <span>{to}</span>
          </>
        ) : (
          <span className="mx-auto truncate tabular-nums">
            <strong className="font-medium text-foreground">{bar.when}</strong> {bar.what}
          </span>
        )}
      </p>
    </div>
  )
}
