'use client'

import { useState } from 'react'

import { Badge } from '@/components/reui/badge'
import { cn } from '@/lib/utils'

import { type Bar, dayBar } from '../bar-data'
import { formatLatency, formatShare, STATUS } from '../labels'
import type { DayHistory, PublicStatus } from '../types'
import { BarSample, Bars } from './bars'
import { DayDialog } from './day-dialog'
import { STATUS_ICON } from './status-badge'
import { cardClassName, Dot, Section } from './status-section'

type PublicMonitor = PublicStatus['sections'][number]['monitors'][number]

/** Single checks are kept this long, so older days have no hours. */
const DAYS_WITH_HOURS = 14
/** More bars than this are too thin for a finger. */
const PHONE_DAYS = 30

/** Words for visitors; the ones of the dashboard are shorter. */
const STATE: Record<PublicMonitor['status'], string> = {
  up: 'Working',
  down: 'Not working',
  pending: 'Being checked',
  maintenance: 'Maintenance',
}

const LEGEND: { shape: Bar['shape']; text: string }[] = [
  { shape: 'up', text: 'Up all day' },
  { shape: { down: 0.4 }, text: 'Down for a part' },
  { shape: 'down', text: 'Down most of the day' },
  { shape: 'none', text: 'No data' },
]

type OpenDay = (monitor: PublicMonitor, day: string) => void

/** One card for every category, in the order the owner gave them. */
export function StatusServices({ sections }: Pick<PublicStatus, 'sections'>) {
  const [picked, setPicked] = useState<{
    monitor: { id: number; name: string }
    day: string
  } | null>(null)
  const open: OpenDay = ({ id, name }, day) => setPicked({ monitor: { id, name }, day })

  return (
    <Section title="Day by day" hint="Every bar is one day, today is on the right.">
      {sections.map(({ name, monitors }) => (
        <section key={name ?? ''} className={cn(cardClassName, 'min-w-0 overflow-hidden')}>
          <header className="flex items-baseline justify-between gap-3 border-b bg-muted/50 px-4 py-3 sm:px-5">
            <h3 className="type-card-title min-w-0 wrap-anywhere">
              {name ?? (sections.length > 1 ? 'Other' : 'Services')}
            </h3>
            <p className="shrink-0 text-muted-foreground tabular-nums">
              {monitors.filter(({ status }) => status === 'up').length} of {monitors.length} working
            </p>
          </header>
          <ul className="divide-y">
            {monitors.map((monitor) => (
              <MonitorItem key={monitor.id} monitor={monitor} onOpenDay={open} />
            ))}
          </ul>
        </section>
      ))}
      <div className="flex flex-wrap justify-between gap-x-8 gap-y-2 px-1 type-caption text-muted-foreground">
        <ul aria-label="What the bars mean" className="flex flex-wrap gap-x-4 gap-y-2">
          {LEGEND.map(({ shape, text }) => (
            <li key={text} className="flex items-center gap-1.5">
              <BarSample shape={shape} />
              {text}
            </li>
          ))}
        </ul>
        <p>Choose one of the last {DAYS_WITH_HOURS} days to see its hours.</p>
      </div>
      <DayDialog
        monitor={picked?.monitor ?? null}
        day={picked?.day ?? null}
        onClose={() => setPicked(null)}
      />
    </Section>
  )
}

function MonitorItem({ monitor, onOpenDay }: { monitor: PublicMonitor; onOpenDay: OpenDay }) {
  const { name, status, uptime, latencyMs, players, history } = monitor
  const Icon = STATUS_ICON[status]
  const facts = [
    status === 'up' && latencyMs !== null && formatLatency(latencyMs),
    status === 'up' && players && `${players.online} of ${players.max} playing`,
  ].filter(Boolean)
  const long = history.length > PHONE_DAYS
  const withHours = new Set(history.slice(-DAYS_WITH_HOURS).map(({ day }) => day))

  const bars = (days: DayHistory[], className?: string) => (
    <div className={className}>
      <Bars
        label={`${name}, the last ${days.length} days`}
        bars={days.map(dayBar)}
        from={`${days.length} days ago`}
        to="today"
        className="h-9"
        canOpen={(day) => withHours.has(day)}
        onOpen={(day) => onOpenDay(monitor, day)}
      />
    </div>
  )

  return (
    <li className="grid gap-3 p-4 sm:p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="col-start-1 row-start-1 flex min-w-0 gap-2.5">
          <span className="flex h-6 items-center">
            <Dot tone={STATUS[status].tone} />
          </span>
          <h4 className="min-w-0 type-card-title wrap-anywhere">{name}</h4>
        </div>
        <p className="col-span-2 row-start-2 pl-4.5 leading-6 text-muted-foreground tabular-nums sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:pl-0">
          {uptime !== null && (
            <span className="font-medium text-foreground">{formatShare(uptime)} up</span>
          )}
          {uptime !== null && facts.length > 0 && ' · '}
          {facts.join(' · ')}
        </p>
        <Badge
          variant={STATUS[status].tone}
          className="col-start-2 row-start-1 mt-0.5 sm:col-start-3"
        >
          <Icon /> {STATE[status]}
        </Badge>
      </div>
      {/* Both are in the page and CSS shows one: the server does not know how wide the screen is. */}
      {long && bars(history.slice(-PHONE_DAYS), 'md:hidden')}
      {bars(history, long ? 'hidden md:block' : undefined)}
    </li>
  )
}
