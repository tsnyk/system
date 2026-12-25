'use client'

import { useEffect, useState } from 'react'

import { RadioTowerIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { EmptyState } from '@/components/shell/page'
import { STATUS_DATA_PATH } from '@/lib/paths'

import { OVERALL } from '../labels'
import type { PublicStatus } from '../types'
import { StatusFigures } from './status-figures'
import { MaintenanceCard, OpenIncident, PastIncidents } from './status-incidents'
import { Dot, Section } from './status-section'
import { StatusServices } from './status-services'

const REFRESH_MS = 60_000

const SENTENCE: Record<PublicStatus['overall'], string> = {
  operational: 'All services answer as they should. There is nothing you need to do.',
  degraded: 'Some services have a problem. See below which ones.',
  outage: 'Important services do not work right now. See below which ones.',
  maintenance: 'Some services are being worked on and may be away for a while.',
  unknown: 'The first checks are still running. Come back in a minute.',
}

/** Asks for the newest state once a minute, but only while someone can see the page. */
function useStatus(initial: PublicStatus | null) {
  const [status, setStatus] = useState(initial)
  const [failed, setFailed] = useState(initial === null)
  useEffect(() => {
    let stopped = false
    let last = Date.now()
    async function refresh() {
      last = Date.now()
      try {
        const response = await fetch(STATUS_DATA_PATH, { signal: AbortSignal.timeout(20_000) })
        if (!response.ok) throw new Error(String(response.status))
        const next = (await response.json()) as PublicStatus
        if (stopped) return
        setStatus(next)
        setFailed(false)
      } catch {
        if (!stopped) setFailed(true)
      }
    }
    const refreshIfDue = () => {
      if (document.visibilityState === 'visible' && Date.now() - last >= REFRESH_MS) void refresh()
    }
    // Shorter than a minute, so coming back to the page after a pause does not wait for a full one.
    const timer = setInterval(refreshIfDue, 5_000)
    document.addEventListener('visibilitychange', refreshIfDue)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfDue)
    }
  }, [])
  return { status, failed }
}

/** The public status page. It gets PublicStatus and nothing else. */
export function StatusView({ initial }: { initial: PublicStatus | null }) {
  const { status, failed } = useStatus(initial)

  if (!status) {
    return (
      <EmptyState
        className="my-auto"
        icon={<RadioTowerIcon />}
        title="The status cannot be shown right now"
        description="This page tries again by itself every minute."
      />
    )
  }

  const open = status.incidents.filter(({ resolvedAt }) => !resolvedAt)
  const past = status.incidents.filter(({ resolvedAt }) => resolvedAt)
  const empty = status.sections.every(({ monitors }) => monitors.length === 0)
  const nothing = empty && status.incidents.length === 0 && status.maintenance.length === 0

  if (nothing) {
    return (
      <EmptyState
        className="my-auto"
        icon={<RadioTowerIcon />}
        title="Nothing to see here yet"
        description="Soon this page shows what works and what does not."
      />
    )
  }

  return (
    <div className="grid animate-page gap-8 md:gap-10">
      <Hero status={status} failed={failed} />
      {!empty && <StatusFigures status={status} />}

      {open.length > 0 && (
        <Section title="Going on now">
          {open.map((incident) => (
            <OpenIncident key={incident.id} incident={incident} />
          ))}
        </Section>
      )}

      {status.maintenance.length > 0 && (
        <Section title="Maintenance">
          {status.maintenance.map((window) => (
            <MaintenanceCard key={window.id} window={window} />
          ))}
        </Section>
      )}

      {!empty && <StatusServices sections={status.sections} />}

      {past.length > 0 && (
        <Section title="Past incidents" hint="What was solved in the last 14 days.">
          <PastIncidents incidents={past} />
        </Section>
      )}
    </div>
  )
}

function Hero({ status, failed }: { status: PublicStatus; failed: boolean }) {
  const { title, tone } = OVERALL[status.overall]
  return (
    <header
      role="status"
      className="grid gap-x-10 gap-y-4 px-1 pt-4 md:grid-cols-[3fr_2fr] md:items-end md:pt-8"
    >
      <div className="grid gap-3">
        <p className="flex items-center gap-2.5 font-medium text-muted-foreground">
          <Dot tone={tone} live={!failed} />
          System status
        </p>
        <h1 className="text-4xl leading-tight font-semibold tracking-tight text-balance md:text-5xl md:leading-tight">
          {title}
        </h1>
      </div>
      <div className="grid gap-1.5 md:pb-2">
        <p className="text-base text-pretty">{SENTENCE[status.overall]}</p>
        <p className="text-muted-foreground">
          {failed ? (
            <span className="text-foreground">
              Could not get the newest state. This is from <LocalTime value={status.updatedAt} />.
            </span>
          ) : (
            <>
              Last updated <LocalTime value={status.updatedAt} />
            </>
          )}
        </p>
      </div>
    </header>
  )
}
