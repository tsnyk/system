'use client'

import { format } from 'date-fns'
import { useMemo, useState } from 'react'

import type { Point } from './chart-data'

import { NOT_REPORTED } from '../format'
import { HOUR_MS, MAX_PAUSE, nearestIndex, segments } from './chart-data'

export interface ChartSpan {
  ms: number
  /** Without a value for longer than this, the line is interrupted. */
  pause: number
  name: string
  /** Below the start and the middle of the chart. */
  ticks: [start: string, middle: string]
  /** date-fns pattern of a single moment */
  clock: string
}
const LAST_HOUR: ChartSpan = {
  ms: HOUR_MS,
  pause: MAX_PAUSE,
  name: 'last hour',
  ticks: ['1 hour ago', '30 min'],
  clock: 'HH:mm:ss',
}

/**
 * One measure over the last hour, or another span. Point at it, tap it, or focus it and use the arrow keys to read
 * single values. The chosen moment stays put while new data arrives, so nothing is announced again.
 */
export function LineChart({
  title,
  points,
  max,
  format: write,
  span = LAST_HOUR,
}: {
  title: string
  points: Point[]
  /** Top of the axis; it always starts at 0. */
  max: number
  format: (value: number | null) => string
  span?: ChartSpan
}) {
  const clock = (time: number) => format(time, span.clock)
  const [picked, setPicked] = useState<number | null>(null)
  const end = points.at(-1)?.time ?? 0
  const start = end - span.ms

  const { lines, areas } = useMemo(() => {
    const x = (time: number) => (((time - start) / span.ms) * 100).toFixed(2)
    const y = (value: number) => (100 - Math.min(value / max, 1) * 100).toFixed(2)
    const runs = segments(
      points.filter(({ time }) => time >= start),
      span.pause,
    )
    const path = (run: (typeof runs)[number]) =>
      run.map(({ time, value }) => `${x(time)} ${y(value)}`).join('L')
    return {
      // `h0` makes a single measurement visible as a dot.
      lines: runs.map((run) => `M${path(run)}h0`).join(''),
      areas: runs.map((run) => `M${x(run[0].time)} 100L${path(run)}V100Z`).join(''),
    }
  }, [points, max, start, span])

  if (points.length === 0) {
    return (
      <figure className="grid gap-2">
        <figcaption className="text-sm font-medium">{title}</figcaption>
        <p className="flex h-32 items-center justify-center rounded-xl bg-muted/50 text-sm text-muted-foreground">
          Nothing measured yet
        </p>
      </figure>
    )
  }

  const latest = points[points.length - 1]
  const index = picked === null ? points.length - 1 : nearestIndex(points, picked)
  const point = points[index]
  const left = Math.min(Math.max(((point.time - start) / span.ms) * 100, 0), 100)

  const pickAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width === 0) return
    const time = start + ((event.clientX - box.left) / box.width) * span.ms
    setPicked(points[nearestIndex(points, time)].time)
  }
  const onKeyDown = (event: React.KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageDown: index - 30,
      PageUp: index + 30,
      Home: 0,
      End: points.length - 1,
    }
    if (event.key === 'Escape') setPicked(null)
    if (!(event.key in steps)) return
    event.preventDefault()
    setPicked(points[Math.min(Math.max(steps[event.key], 0), points.length - 1)].time)
  }

  return (
    <figure className="grid min-w-0 gap-3">
      <figcaption className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{title}</span>
        <span className="tabular-nums text-muted-foreground">{write(latest.value)}</span>
      </figcaption>
      <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2 text-xs text-muted-foreground tabular-nums">
        <div aria-hidden className="relative h-32 text-right whitespace-nowrap">
          <span className="absolute top-0 right-0 -translate-y-1/2">{write(max)}</span>
          <span className="absolute top-1/2 right-0 -translate-y-1/2">{write(max / 2)}</span>
          <span className="absolute right-0 bottom-0 translate-y-1/2">{write(0)}</span>
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${title}, ${span.name}. Use the arrow keys to read single values.`}
          aria-valuemin={Math.round(points[0].time / 1000)}
          aria-valuemax={Math.round(end / 1000)}
          aria-valuenow={Math.round(point.time / 1000)}
          aria-valuetext={`${clock(point.time)}: ${write(point.value)}`}
          className="relative h-32 cursor-crosshair touch-pan-y rounded-sm outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
          onPointerDown={pickAt}
          onPointerMove={pickAt}
          onPointerLeave={(event) => {
            // After a tap the value stays until something else is tapped.
            if (event.pointerType !== 'touch') setPicked(null)
          }}
          onFocus={() => setPicked((old) => old ?? latest.time)}
          onBlur={() => setPicked(null)}
          onKeyDown={onKeyDown}
        >
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            {[0, 50, 100].map((y) => (
              <line
                key={y}
                x1="0"
                x2="100"
                y1={y}
                y2={y}
                className="stroke-border"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={areas} className="fill-primary/10" />
            <path
              d={lines}
              className="fill-none stroke-primary"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {picked !== null && (
            <div aria-hidden className="pointer-events-none">
              <span
                className="absolute inset-y-0 w-px bg-muted-foreground/60"
                style={{ left: `${left}%` }}
              />
              {point.value !== null && (
                <span
                  className="absolute size-2 -translate-1/2 rounded-full bg-primary ring-2 ring-card"
                  style={{
                    left: `${left}%`,
                    top: `${100 - Math.min(point.value / max, 1) * 100}%`,
                  }}
                />
              )}
              {/* Shifted by its own share, so it never leaves the chart. */}
              <span
                className="absolute bottom-full z-10 mb-1 rounded-xl bg-popover px-2.5 py-1.5 whitespace-nowrap text-popover-foreground shadow-md ring-1 ring-foreground/10"
                style={{ left: `${left}%`, transform: `translateX(-${left}%)` }}
              >
                <strong className="font-semibold">
                  {point.value === null ? NOT_REPORTED : write(point.value)}
                </strong>{' '}
                <span className="text-muted-foreground">{clock(point.time)}</span>
              </span>
            </div>
          )}
        </div>
        <div aria-hidden className="col-start-2 flex justify-between pt-2">
          <span>{span.ticks[0]}</span>
          <span>{span.ticks[1]}</span>
          <span>now</span>
        </div>
      </div>
    </figure>
  )
}
