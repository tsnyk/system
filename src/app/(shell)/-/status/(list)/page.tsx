import Link from 'next/link'

import { AutoRefresh } from '@/apps/status/components/auto-refresh'
import { MonitorBoard } from '@/apps/status/components/monitor-board'
import { MonitorList } from '@/apps/status/components/monitor-list'
import { MonitorsToolbar } from '@/apps/status/components/monitors-toolbar'
import { STATUS_ICON } from '@/apps/status/components/status-badge'
import { STATUS } from '@/apps/status/labels'
import { MONITOR_TYPES } from '@/apps/status/monitor-types'
import { filterMonitors, monitorsHref, parseMonitorQuery } from '@/apps/status/query'
import { listMonitors, listSections } from '@/apps/status/service'
import type { MonitorStatus } from '@/apps/status/types'
import { requireSession } from '@/auth/session'
import { ArrowUpRightIcon, PlusIcon, RadioTowerIcon } from '@/components/icons'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { STATUS_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function StatusPage({ searchParams }: Props) {
  await requireSession()
  const query = parseMonitorQuery(await searchParams)
  const [monitors, sections] = await Promise.all([listMonitors(), listSections()])
  const shown = filterMonitors(monitors, query)
  const header = (
    <PageHeader
      title="Status"
      description="Watches your websites, servers, containers and games."
      actions={
        <>
          <Button variant="outline" nativeButton={false} render={<Link href={STATUS_PATH} />}>
            <ArrowUpRightIcon /> Public page
          </Button>
          <Button nativeButton={false} render={<Link href="/-/status/new" />}>
            <PlusIcon /> Add monitor
          </Button>
        </>
      }
    />
  )

  if (monitors.length === 0) {
    return (
      <PageContainer>
        {header}
        <EmptyState
          icon={<RadioTowerIcon />}
          title="Nothing is watched yet"
          description="Add a website, a server, a container or a game server. It is checked every minute, and you choose which ones visitors of the status page see."
          action={
            <Button nativeButton={false} render={<Link href="/-/status/new" />}>
              <PlusIcon /> Add monitor
            </Button>
          }
        />
      </PageContainer>
    )
  }

  const count = (status: MonitorStatus) =>
    monitors.filter((monitor) => monitor.status === status).length
  // Always the two that matter, and the others only when there are any.
  const totals = (Object.keys(STATUS) as MonitorStatus[])
    .map((status) => ({ status, total: count(status) }))
    .filter(({ status, total }) => total > 0 || status === 'up' || status === 'down')

  return (
    <PageContainer>
      <AutoRefresh seconds={30} />
      {header}
      <ul aria-label="Totals" className="flex flex-wrap gap-3">
        {totals.map(({ status, total }) => {
          const Icon = STATUS_ICON[status]
          const active = query.status === status
          return (
            <li key={status} className="min-w-32 flex-1">
              <Link
                href={monitorsHref({ ...query, status: active ? undefined : status })}
                aria-current={active || undefined}
                className={cn(
                  'flex h-full items-center justify-between gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/8 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 dark:ring-foreground/10',
                  active && 'ring-2 ring-primary dark:ring-primary',
                )}
              >
                <span>
                  <span className="type-section block tabular-nums">{total}</span>
                  <span className="text-muted-foreground">{STATUS[status].label}</span>
                </span>
                <Icon
                  className={cn(
                    'size-5 text-muted-foreground',
                    total > 0 && status === 'up' && 'text-success-foreground dark:text-success',
                    total > 0 && status === 'down' && 'text-destructive',
                  )}
                />
              </Link>
            </li>
          )
        })}
      </ul>
      <MonitorsToolbar
        query={query}
        kinds={MONITOR_TYPES.filter((type) => monitors.some((monitor) => monitor.type === type))}
      />
      {shown.length === 0 ? (
        <EmptyState
          title="No matching monitors"
          description="Try fewer words or filters."
          action={
            <Button variant="outline" nativeButton={false} render={<Link href="/-/status" />}>
              Show all monitors
            </Button>
          }
        />
      ) : query.q || query.status || query.kind ? (
        <MonitorList monitors={shown} />
      ) : (
        <MonitorBoard monitors={monitors} sections={sections} />
      )}
    </PageContainer>
  )
}
