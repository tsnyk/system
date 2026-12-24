'use client'

import { useEffect, useState } from 'react'

import {
  CalendarClockIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  InfoIcon,
  RadioTowerIcon,
  TriangleAlertIcon,
  WrenchIcon,
} from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { EmptyState } from '@/components/shell/page'
import { STATUS_DATA_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'

import { dayBar } from '../bar-data'
import { formatLatency, formatShare, IMPACT, isRunning, OVERALL, STATUS } from '../labels'
import type { PublicStatus } from '../types'
import { Bars } from './bars'
import { IncidentUpdates } from './incident-updates'
import { STATUS_ICON } from './status-badge'

const REFRESH_MS = 60_000

type PublicMonitor = PublicStatus['sections'][number]['monitors'][number]

/** Words for visitors; the ones of the dashboard are shorter. */
const STATE: Record<PublicMonitor['status'], string> = {
  up: 'Working',
  down: 'Not working',
  pending: 'Being checked',
  maintenance: 'Maintenance',
}

const OVERALL_ICON = {
  operational: CircleCheckIcon,
  degraded: TriangleAlertIcon,
  outage: CircleAlertIcon,
  maintenance: WrenchIcon,
  unknown: ClockIcon,
}

const cardClassName =
  'rounded-2xl bg-card text-card-foreground ring-1 ring-foreground/8 dark:ring-foreground/10'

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

  const { title, tone } = OVERALL[status.overall]
  const Icon = OVERALL_ICON[status.overall]
  return (
    <div className="grid animate-page gap-8">
      <header className={cn(cardClassName, 'flex items-center gap-4 p-5 sm:p-6')}>
        <Badge variant={tone} radius="full" className="size-12 p-0 [&_svg]:size-6!">
          <Icon />
        </Badge>
        <div className="grid min-w-0 gap-0.5" role="status">
          <h1 className="type-title text-balance">{title}</h1>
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

      {open.length > 0 && (
        <Section title="Going on now">
          {open.map((incident) => (
            <IncidentCard key={incident.id} incident={incident} />
          ))}
        </Section>
      )}

      {status.maintenance.length > 0 && (
        <Section title="Maintenance">
          {status.maintenance.map((window) => (
            <article key={window.id} className={cn(cardClassName, 'flex gap-3 p-5')}>
              <CalendarClockIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <div className="grid min-w-0 gap-1">
                <h3 className="type-card-title wrap-anywhere">{window.title}</h3>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                  <Badge variant={isRunning(window) ? 'info-light' : 'secondary'}>
                    {isRunning(window) ? 'Now' : 'Planned'}
                  </Badge>
                  <span>
                    <LocalTime value={window.startsAt} /> to <LocalTime value={window.endsAt} />
                  </span>
                </p>
                <Affected names={window.monitors} />
                {window.message && (
                  <p className="wrap-anywhere whitespace-pre-line">{window.message}</p>
                )}
              </div>
            </article>
          ))}
        </Section>
      )}

      {status.sections.map(({ name, monitors }) => (
        <Section
          key={name ?? ''}
          title={name ?? (status.sections.length > 1 ? 'Other' : 'Services')}
        >
          <ul className={cn(cardClassName, 'divide-y')}>
            {monitors.map((monitor) => (
              <MonitorItem key={monitor.id} monitor={monitor} />
            ))}
          </ul>
        </Section>
      ))}

      {past.length > 0 && (
        <Section title="Past incidents">
          {past.map((incident) => (
            <IncidentCard key={incident.id} incident={incident} />
          ))}
        </Section>
      )}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="type-section px-1 wrap-anywhere">{title}</h2>
      {children}
    </section>
  )
}

function Affected({ names }: { names: string[] }) {
  if (names.length === 0) return null
  return <p className="wrap-anywhere text-muted-foreground">Affects {names.join(', ')}</p>
}

function IncidentCard({ incident }: { incident: PublicStatus['incidents'][number] }) {
  const { label, tone } = IMPACT[incident.impact]
  return (
    <article className={cn(cardClassName, 'grid gap-4 p-5')}>
      <div className="grid gap-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="type-card-title min-w-0 wrap-anywhere">{incident.title}</h3>
          <Badge variant={incident.resolvedAt ? 'success-light' : tone} className="mt-0.5">
            {incident.resolvedAt ? (
              <CircleCheckIcon />
            ) : incident.impact === 'none' ? (
              <InfoIcon />
            ) : (
              <TriangleAlertIcon />
            )}
            {incident.resolvedAt ? 'Resolved' : label}
          </Badge>
        </div>
        <Affected names={incident.monitors} />
      </div>
      <IncidentUpdates updates={incident.updates} />
    </article>
  )
}

function MonitorItem({ monitor }: { monitor: PublicMonitor }) {
  const { name, status, uptime, latencyMs, players, history } = monitor
  const Icon = STATUS_ICON[status]
  const facts = [
    uptime !== null && `${formatShare(uptime)} up`,
    status === 'up' && latencyMs !== null && formatLatency(latencyMs),
    status === 'up' && players && `${players.online} of ${players.max} playing`,
  ].filter(Boolean)
  return (
    <li className="grid gap-3 p-4 sm:p-5">
      <div className="grid gap-0.5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 text-base leading-6 font-medium wrap-anywhere">{name}</h3>
          <Badge variant={STATUS[status].tone} className="mt-0.5">
            <Icon /> {STATE[status]}
          </Badge>
        </div>
        {facts.length > 0 && (
          <p className="text-muted-foreground tabular-nums">{facts.join(' · ')}</p>
        )}
      </div>
      <Bars
        label={`${name}, the last ${history.length} days`}
        bars={history.map(dayBar)}
        from={`${history.length} days ago`}
        to="today"
      />
    </li>
  )
}
