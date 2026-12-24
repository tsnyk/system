import type { Metadata } from 'next'

import {
  DeleteIncidentButton,
  IncidentDialog,
  IncidentUpdateDialog,
} from '@/apps/status/components/incident-forms'
import { IncidentUpdates } from '@/apps/status/components/incident-updates'
import { monitorOptions } from '@/apps/status/form-data'
import { IMPACT } from '@/apps/status/labels'
import { listIncidents } from '@/apps/status/service'
import { requireSession } from '@/auth/session'
import { CircleCheckIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const metadata: Metadata = { title: 'Incidents' }

export default async function IncidentsPage() {
  await requireSession()
  const [incidents, monitors] = await Promise.all([listIncidents(), monitorOptions()])
  const names = new Map(monitors.map(({ id, name }) => [id, name]))
  return (
    <PageContainer>
      <PageHeader
        title="Incidents"
        description="What went wrong, written by you for the visitors of the status page."
        actions={<IncidentDialog monitors={monitors} />}
      />
      {incidents.length === 0 && (
        <EmptyState
          icon={<CircleCheckIcon />}
          title="No incidents"
          description="When something breaks, tell visitors here what is going on and when it is fixed."
        />
      )}
      {incidents.map((incident) => {
        const affected = incident.monitorIds.flatMap((id) => names.get(id) ?? [])
        return (
          <Card key={incident.id}>
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid min-w-0 gap-1">
                  <CardTitle>
                    <h2 className="wrap-anywhere">{incident.title}</h2>
                  </CardTitle>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
                    <Badge
                      variant={incident.resolvedAt ? 'success-light' : IMPACT[incident.impact].tone}
                    >
                      {incident.resolvedAt ? 'Resolved' : IMPACT[incident.impact].label}
                    </Badge>
                    <span>
                      <LocalTime value={incident.startedAt} />
                      {incident.resolvedAt && (
                        <>
                          {' to '}
                          <LocalTime value={incident.resolvedAt} />
                        </>
                      )}
                    </span>
                    {affected.length > 0 && (
                      <span className="wrap-anywhere">· {affected.join(', ')}</span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!incident.resolvedAt && <IncidentUpdateDialog incident={incident} resolve />}
                  <IncidentUpdateDialog incident={incident} />
                  <IncidentDialog incident={incident} monitors={monitors} />
                  <DeleteIncidentButton id={incident.id} title={incident.title} />
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <IncidentUpdates updates={incident.updates} />
            </CardContent>
          </Card>
        )
      })}
    </PageContainer>
  )
}
