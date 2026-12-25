'use client'

import { format } from 'date-fns'

import {
  CalendarClockIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
} from '@/components/icons'
import { LocalTime, useHydrated } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { SmoothDetails } from '@/components/smooth-details'
import { cn } from '@/lib/utils'

import { formatMinutes, IMPACT, isRunning } from '../labels'
import type { PublicStatus } from '../types'
import { IncidentUpdates } from './incident-updates'
import { Affected, cardClassName } from './status-section'

type PublicIncident = PublicStatus['incidents'][number]

export function OpenIncident({ incident }: { incident: PublicIncident }) {
  const { label, tone } = IMPACT[incident.impact]
  return (
    <article className={cn(cardClassName, 'grid gap-4 p-4 sm:p-5')}>
      <div className="grid gap-1">
        <div className="flex items-start justify-between gap-3">
          <h3 className="type-card-title min-w-0 wrap-anywhere">{incident.title}</h3>
          <Badge variant={tone} className="mt-0.5">
            {incident.impact === 'none' ? <InfoIcon /> : <TriangleAlertIcon />}
            {label}
          </Badge>
        </div>
        <p className="text-muted-foreground">
          Since <LocalTime value={incident.startedAt} />
        </p>
        <Affected names={incident.monitors} />
      </div>
      <IncidentUpdates updates={incident.updates} />
    </article>
  )
}

export function MaintenanceCard({ window }: { window: PublicStatus['maintenance'][number] }) {
  return (
    <article className={cn(cardClassName, 'flex gap-3 p-4 sm:p-5')}>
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
          <p className="max-w-prose wrap-anywhere whitespace-pre-line">{window.message}</p>
        )}
      </div>
    </article>
  )
}

/** "28 minutes", "3 h 10 min", and days once hours are hard to picture. */
function duration(from: string, to: string) {
  const minutes = (Date.parse(to) - Date.parse(from)) / 60_000
  return minutes < 48 * 60 ? formatMinutes(minutes) : `${Math.round(minutes / 1440)} days`
}

/** Past incidents, in one card. */
export function PastIncidents({ incidents }: Pick<PublicStatus, 'incidents'>) {
  return (
    <ul className={cn(cardClassName, 'divide-y')}>
      {incidents.map((incident) => (
        <li key={incident.id} className="flex gap-3 p-4 sm:gap-4 sm:p-5">
          <DateTile value={incident.startedAt} />
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex items-start justify-between gap-3">
              <h3 className="type-card-title min-w-0 wrap-anywhere">{incident.title}</h3>
              <Badge variant="success-light" className="mt-0.5">
                <CircleCheckIcon /> Resolved
              </Badge>
            </div>
            <p className="text-muted-foreground">
              <LocalTime value={incident.startedAt} /> · {IMPACT[incident.impact].label}
              {incident.resolvedAt &&
                ` · Took ${duration(incident.startedAt, incident.resolvedAt)}`}
            </p>
            <Affected names={incident.monitors} />
            {incident.updates.length > 0 && (
              <SmoothDetails className="group">
                <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm py-1.5 font-medium outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
                  <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" />
                  Show {incident.updates.length} update{incident.updates.length === 1 ? '' : 's'}
                </summary>
                <div className="pt-2">
                  <IncidentUpdates updates={incident.updates} />
                </div>
              </SmoothDetails>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

/** The visitor's own day, like the time next to it, so it is empty until the browser takes over. */
function DateTile({ value }: { value: string }) {
  const hydrated = useHydrated()
  const date = new Date(value)
  return (
    <div
      aria-hidden
      className="grid size-12 shrink-0 content-center rounded-lg bg-muted text-center ring-1 ring-foreground/8"
    >
      <span className="h-6 text-lg leading-6 font-semibold tabular-nums">
        {hydrated && format(date, 'd')}
      </span>
      <span className="h-4 type-caption text-muted-foreground">
        {hydrated && format(date, 'MMM')}
      </span>
    </div>
  )
}
