import type { Metadata } from 'next'

import {
  DeleteMaintenanceButton,
  MaintenanceDialog,
} from '@/apps/status/components/maintenance-forms'
import { monitorOptions } from '@/apps/status/form-data'
import { isRunning } from '@/apps/status/labels'
import { listMaintenance } from '@/apps/status/service'
import { requireSession } from '@/auth/session'
import { CalendarClockIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Card } from '@/components/ui/card'

export const metadata: Metadata = { title: 'Maintenance' }

export default async function MaintenancePage() {
  await requireSession()
  const [windows, monitors] = await Promise.all([listMaintenance(), monitorOptions()])
  const names = new Map(monitors.map(({ id, name }) => [id, name]))
  const now = new Date().toISOString()
  return (
    <PageContainer>
      <PageHeader
        title="Maintenance"
        description="Planned work. Its monitors do not count as down during that time."
        actions={<MaintenanceDialog monitors={monitors} />}
      />
      {windows.length === 0 ? (
        <EmptyState
          icon={<CalendarClockIcon />}
          title="Nothing planned"
          description="Plan the time in which you turn something off, so visitors know before it happens."
        />
      ) : (
        <Card className="gap-0 py-0">
          <ul className="divide-y">
            {windows.map((window) => (
              <li
                key={window.id}
                className="flex flex-wrap items-start justify-between gap-3 p-4 md:px-5"
              >
                <div className="grid min-w-0 flex-1 basis-60 gap-1">
                  <h2 className="type-card-title wrap-anywhere">{window.title}</h2>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                    {isRunning(window) ? (
                      <Badge variant="info-light">Now</Badge>
                    ) : (
                      <Badge variant="secondary">{window.endsAt <= now ? 'Over' : 'Planned'}</Badge>
                    )}
                    <span>
                      <LocalTime value={window.startsAt} /> to <LocalTime value={window.endsAt} />
                    </span>
                  </p>
                  <p className="wrap-anywhere text-muted-foreground">
                    {window.monitorIds.flatMap((id) => names.get(id) ?? []).join(', ')}
                  </p>
                  {window.message && (
                    <p className="max-w-prose wrap-anywhere whitespace-pre-line">
                      {window.message}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <MaintenanceDialog maintenance={window} monitors={monitors} />
                  <DeleteMaintenanceButton id={window.id} title={window.title} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </PageContainer>
  )
}
