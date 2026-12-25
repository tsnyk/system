'use client'

import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { STATUS_DAY_PATH } from '@/lib/paths'

import { hourBar } from '../bar-data'
import { formatLatency, formatShare } from '../labels'
import type { PublicDay } from '../types'
import { Bars } from './bars'

const TIMEOUT_MS = 20_000

const longDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' })

/** The hours of one day of one monitor. Open while both are set. */
export function DayDialog({
  monitor,
  day,
  onClose,
}: {
  monitor: { id: number; name: string } | null
  day: string | null
  onClose: () => void
}) {
  const open = monitor !== null && day !== null
  // Kept after closing, so that the dialog is not empty while it fades out.
  const [shown, setShown] = useState<{ id: number; name: string; day: string } | null>(null)
  if (open && (shown?.id !== monitor.id || shown.name !== monitor.name || shown.day !== day)) {
    setShown({ id: monitor.id, name: monitor.name, day })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        {shown && (
          <>
            <DialogHeader className="pr-8">
              <DialogTitle className="wrap-anywhere">{shown.name}</DialogTitle>
              <DialogDescription>
                {longDate.format(new Date(`${shown.day}T00:00:00Z`))}
              </DialogDescription>
            </DialogHeader>
            <Hours key={`${shown.id} ${shown.day}`} id={shown.id} day={shown.day} active={open} />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function useDay(id: number, day: string, active: boolean) {
  const [state, setState] = useState<PublicDay | 'loading' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!active) return
    let stopped = false
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    async function load() {
      try {
        const query = new URLSearchParams({ monitor: String(id), day })
        const response = await fetch(`${STATUS_DAY_PATH}?${query}`, { signal: controller.signal })
        if (!response.ok) throw new Error(String(response.status))
        const next = (await response.json()) as PublicDay
        if (!stopped) setState(next)
      } catch {
        if (!stopped) setState('failed')
      } finally {
        clearTimeout(timer)
      }
    }
    void load()
    return () => {
      stopped = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [id, day, active, attempt])
  const retry = () => {
    setState('loading')
    setAttempt((old) => old + 1)
  }
  return { state, retry }
}

function Hours({ id, day, active }: { id: number; day: string; active: boolean }) {
  const { state, retry } = useDay(id, day, active)

  // Every state is as high as the bars, so that the dialog does not jump.
  if (state === 'loading') {
    return (
      <div role="status" className="grid h-37 content-between">
        <span className="sr-only">Loading</span>
        <Skeleton className="h-11" />
        <Skeleton className="mb-5.5 h-16" />
      </div>
    )
  }
  if (state === 'failed') {
    return (
      <div className="grid h-37 place-content-center justify-items-center gap-3 text-center">
        <p role="alert">Could not load this day.</p>
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      </div>
    )
  }

  const uptime = average(state.hours.map((hour) => hour.uptime))
  if (uptime === null) {
    return (
      <p className="grid h-37 place-content-center text-center text-muted-foreground">
        No data for this day.
      </p>
    )
  }
  return (
    <div className="grid h-37 content-between">
      <dl className="grid grid-cols-2 gap-4">
        <Fact label="Uptime" value={formatShare(uptime)} />
        <Fact
          label="Average response"
          value={formatLatency(average(state.hours.map((hour) => hour.latencyMs)))}
        />
      </dl>
      <Bars
        label="Every hour of the day"
        bars={state.hours.map(hourBar)}
        from="00:00 UTC"
        to="24:00 UTC"
        className="h-16"
      />
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs leading-4 text-muted-foreground">{label}</dt>
      <dd className="text-lg leading-7 font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

/** Hours without data do not count. */
function average(values: (number | null)[]): number | null {
  const known = values.filter((value) => value !== null)
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null
}
