import Link from 'next/link'

import { PageSection } from '@/components/shell/page'
import { Card } from '@/components/ui/card'

import { formatLatency, formatShare, kindLabel } from '../labels'
import { bySection } from '../query'
import type { Monitor } from '../types'
import { BeatsBar } from './beats-bar'
import { StatusBadge } from './status-badge'

export function MonitorList({ monitors }: { monitors: Monitor[] }) {
  const sections = bySection(monitors)
  return sections.map(({ name, monitors }) => (
    <PageSection key={name ?? ''} title={name ?? (sections.length > 1 ? 'Other' : undefined)}>
      <Card className="gap-0 py-0">
        <ul className="divide-y">
          {monitors.map((monitor) => (
            <MonitorRow key={monitor.id} monitor={monitor} />
          ))}
        </ul>
      </Card>
    </PageSection>
  ))
}

function MonitorRow({ monitor }: { monitor: Monitor }) {
  const { status, lastResult, uptime } = monitor
  const problem = status === 'down' || status === 'pending' ? lastResult?.message : null
  return (
    <li className="relative grid gap-3 p-4 transition-colors duration-150 hover:bg-accent/40 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)] md:items-center md:gap-6 md:px-5">
      <div className="grid min-w-0 gap-1">
        <div className="flex items-start justify-between gap-3 md:justify-start">
          <p className="min-w-0 text-base leading-6 font-medium wrap-anywhere">
            {/* The whole row opens the monitor, except the bars, which can be read. */}
            <Link
              href={`/-/status/${monitor.id}`}
              className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
            >
              {monitor.name}
            </Link>
          </p>
          <StatusBadge status={status} className="mt-0.5" />
        </div>
        <p className="text-muted-foreground">
          {[
            kindLabel(monitor.type),
            uptime.month !== null && `${formatShare(uptime.month)} in 30 days`,
            status === 'up' && lastResult?.latencyMs != null && formatLatency(lastResult.latencyMs),
            lastResult?.details?.playersOnline !== undefined &&
              `${lastResult.details.playersOnline} of ${lastResult.details.playersMax ?? '?'} playing`,
            monitor.isPublic && 'public',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {problem && <p className="line-clamp-2 wrap-anywhere text-destructive">{problem}</p>}
      </div>
      <div className="relative z-1 min-w-0">
        <BeatsBar beats={monitor.recent} name={monitor.name} />
      </div>
    </li>
  )
}
