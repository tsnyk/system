'use client'

import { niceMax } from '@/apps/infrastructure/components/chart-data'
import { LineChart, type ChartSpan } from '@/apps/infrastructure/components/line-chart'

import { formatLatency } from '../labels'

const LAST_DAY: ChartSpan = {
  ms: 24 * 3_600_000,
  pause: 0,
  name: 'last 24 hours',
  ticks: ['24 hours ago', '12 hours'],
  clock: 'd MMM, HH:mm',
}

/** Response time of the last 24 hours. A failed check interrupts the line. */
export function LatencyChart({
  points,
  intervalSec,
}: {
  points: { time: number; value: number | null }[]
  intervalSec: number
}) {
  return (
    <LineChart
      title="Response time"
      points={points}
      max={niceMax(
        points.map(({ value }) => value),
        10,
      )}
      format={(value) => (value === null ? 'no answer' : formatLatency(value))}
      // A check may start late, so only a longer silence is a gap.
      span={{ ...LAST_DAY, pause: Math.max(intervalSec * 2500, 120_000) }}
    />
  )
}
