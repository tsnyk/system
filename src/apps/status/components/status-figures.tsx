import { cn } from '@/lib/utils'

import { formatShare, type Tone } from '../labels'
import type { PublicStatus } from '../types'
import { cardClassName, Dot } from './status-section'

/** The whole system in four numbers. */
export function StatusFigures({ status }: { status: PublicStatus }) {
  const monitors = status.sections.flatMap((section) => section.monitors)
  const count = (state: (typeof monitors)[number]['status']) =>
    monitors.filter(({ status }) => status === state).length
  const [up, down, pending, maintenance] = [
    count('up'),
    count('down'),
    count('pending'),
    count('maintenance'),
  ]
  const shares = monitors.flatMap(({ uptime }) => (uptime === null ? [] : [uptime]))
  const average = shares.length
    ? shares.reduce((sum, share) => sum + share, 0) / shares.length
    : null
  const open = status.incidents.filter(({ resolvedAt }) => !resolvedAt).length

  return (
    <dl
      className={cn(
        cardClassName,
        'grid grid-cols-2 gap-px overflow-hidden bg-border lg:grid-cols-4',
      )}
    >
      <Figure
        label="Uptime"
        value={average === null ? '–' : formatShare(average)}
        text={average === null ? 'No data yet' : 'Average of the last 90 days'}
        tone={average === null ? 'secondary' : 'success-light'}
      />
      <Figure
        label="Working now"
        value={`${up}/${monitors.length}`}
        text={pending ? `${pending} being checked` : 'Services that answer'}
        tone={up === monitors.length ? 'success-light' : 'warning-light'}
      />
      <Figure
        label="Out of service"
        value={String(down + maintenance)}
        text={
          [down && `${down} not working`, maintenance && `${maintenance} in maintenance`]
            .filter(Boolean)
            .join(', ') || 'No service is down'
        }
        tone={down ? 'destructive-light' : maintenance ? 'info-light' : 'success-light'}
      />
      <Figure
        label="Incidents"
        value={String(status.incidents.length)}
        text={`Last 14 days, ${open || 'none'} open`}
        tone={open ? 'warning-light' : 'secondary'}
      />
    </dl>
  )
}

function Figure({
  label,
  value,
  text,
  tone,
}: {
  label: string
  value: string
  text: string
  tone: Tone
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-card p-4 sm:p-5">
      <dt className="flex items-center gap-2 type-caption font-medium text-muted-foreground">
        <Dot tone={tone} />
        {label}
      </dt>
      <dd className="type-title tabular-nums">{value}</dd>
      <dd className="type-caption text-muted-foreground">{text}</dd>
    </div>
  )
}
