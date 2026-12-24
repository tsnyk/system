import type { Metadata } from 'next'
import Link from 'next/link'

import { dayBar } from '@/apps/status/bar-data'
import { AutoRefresh } from '@/apps/status/components/auto-refresh'
import { Bars } from '@/apps/status/components/bars'
import { LatencyChart } from '@/apps/status/components/latency-chart'
import { MonitorActions } from '@/apps/status/components/monitor-actions'
import { PushAddress } from '@/apps/status/components/push-address'
import { StatusBadge } from '@/apps/status/components/status-badge'
import { parseIds } from '@/apps/status/form'
import { getMonitorOr404 } from '@/apps/status/get-monitor'
import { formatLatency, formatShare, kindLabel } from '@/apps/status/labels'
import { fieldsOf, MONITOR_KINDS } from '@/apps/status/monitor-types'
import { pushUrl } from '@/apps/status/push-url'
import { getHistory, listMonitors } from '@/apps/status/service'
import type { Monitor } from '@/apps/status/types'
import { ArrowLeftIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { CrumbLabel } from '@/components/shell/crumbs'
import { DetailLayout, FactList, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getMonitorOr404((await params).id)).name }
}

const SHOWN_CHECKS = 20

export default async function MonitorPage({ params }: Props) {
  const monitor = await getMonitorOr404((await params).id)
  const history = await getHistory(monitor.id, { days: 90 })
  const beats = history?.beats ?? []
  const { lastResult, uptime } = monitor
  const { mode } = MONITOR_KINDS[monitor.type]
  const measured = beats.some(({ latencyMs }) => latencyMs !== null)

  return (
    <PageContainer>
      <AutoRefresh seconds={30} />
      <CrumbLabel href={`/-/status/${monitor.id}`} label={monitor.name} />
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        nativeButton={false}
        render={<Link href="/-/status" />}
      >
        <ArrowLeftIcon /> All monitors
      </Button>
      <PageHeader
        title={<span className="wrap-anywhere">{monitor.name}</span>}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusBadge status={monitor.status} />
            <span>{kindLabel(monitor.type)}</span>
            {monitor.lastChangeAt && (
              <span>
                · since <LocalTime value={monitor.lastChangeAt} />
              </span>
            )}
          </span>
        }
        actions={
          <MonitorActions
            id={monitor.id}
            name={monitor.name}
            paused={monitor.paused}
            canCheck={mode !== 'push'}
          />
        }
      />

      <DetailLayout aside={<Aside monitor={monitor} members={await memberNames(monitor)} />}>
        {monitor.pushToken && (
          <PushAddress url={pushUrl(monitor.pushToken)} intervalSec={monitor.intervalSec} />
        )}
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Last 90 days</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5">
            <Bars
              label="The last 90 days"
              bars={(history?.days ?? []).map(dayBar)}
              from="90 days ago"
              to="today"
              className="h-10"
            />
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {(
                [
                  ['24 hours', uptime.day],
                  ['7 days', uptime.week],
                  ['30 days', uptime.month],
                  ['90 days', uptime.quarter],
                ] as const
              ).map(([label, share]) => (
                <div key={label}>
                  <dt className="type-caption text-muted-foreground">{label}</dt>
                  <dd className="text-base font-medium tabular-nums">{formatShare(share)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
        {measured && (
          <Card>
            <CardContent>
              <LatencyChart
                points={beats.map(({ at, latencyMs, status }) => ({
                  time: Date.parse(at),
                  value: status === 'down' ? null : latencyMs,
                }))}
                intervalSec={monitor.intervalSec}
              />
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Last checks</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {beats.length === 0 ? (
              <p className="text-muted-foreground">
                {monitor.lastCheckAt ? 'No checks in the last 24 hours.' : 'Not checked yet.'}
              </p>
            ) : (
              <ul className="-my-3 divide-y">
                {beats
                  .slice(-SHOWN_CHECKS)
                  .reverse()
                  .map((beat) => (
                    <li
                      key={beat.at}
                      className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 py-3 sm:grid-cols-[8.5rem_7rem_minmax(0,1fr)_auto]"
                    >
                      <LocalTime
                        value={beat.at}
                        className="text-muted-foreground tabular-nums max-sm:order-2"
                      />
                      <StatusBadge status={beat.status} className="max-sm:order-1" />
                      <span className="wrap-anywhere max-sm:order-4 max-sm:col-span-2">
                        {beat.message ?? ''}
                      </span>
                      <span className="text-muted-foreground tabular-nums max-sm:order-3 max-sm:hidden">
                        {formatLatency(beat.latencyMs)}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
        {monitor.notes && (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Notes</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="max-w-prose wrap-anywhere whitespace-pre-line">{monitor.notes}</p>
            </CardContent>
          </Card>
        )}
        {lastResult === null && beats.length === 0 && mode === 'push' && (
          <p className="text-muted-foreground">It starts with the first call of its address.</p>
        )}
      </DetailLayout>
    </PageContainer>
  )
}

async function memberNames(monitor: Monitor) {
  if (MONITOR_KINDS[monitor.type].mode !== 'group') return []
  const ids = parseIds(String(monitor.config.monitorIds ?? ''))
  return (await listMonitors()).filter(({ id }) => ids.includes(id))
}

function Aside({ monitor, members }: { monitor: Monitor; members: Monitor[] }) {
  const { lastResult, config } = monitor
  const details = lastResult?.details
  const settings = fieldsOf(monitor.type).filter(({ name }) => name !== 'monitorIds')
  return (
    <>
      <FactList
        title="Now"
        items={[
          {
            label: 'Last check',
            value: monitor.lastCheckAt && <LocalTime value={monitor.lastCheckAt} />,
          },
          {
            label: 'Response time',
            value: lastResult?.latencyMs != null && formatLatency(lastResult.latencyMs),
          },
          { label: 'Answer', value: lastResult?.message },
          {
            label: 'Certificate ends',
            value: details?.certExpiresAt && <LocalTime value={details.certExpiresAt} />,
          },
          {
            label: 'Players',
            value:
              details?.playersOnline !== undefined &&
              `${details.playersOnline} of ${details.playersMax ?? '?'}`,
          },
          { label: 'Version', value: details?.version },
          { label: 'Text in the server list', value: details?.motd },
          { label: 'Container', value: details?.containerState },
          { label: 'Health', value: details?.containerHealth },
        ].map((item) => ({ ...item, value: item.value || null }))}
      />
      {members.length > 0 && (
        <FactList
          title="Monitors in it"
          items={members.map(({ id, name, status }) => ({
            key: String(id),
            label: <StatusBadge status={status} />,
            value: (
              <Link href={`/-/status/${id}`} className="underline-offset-2 hover:underline">
                {name}
              </Link>
            ),
          }))}
        />
      )}
      <FactList
        title="Settings"
        items={[
          ...settings.map(({ name, label, kind, secret }) => ({
            key: name,
            label,
            value: secret
              ? monitor.secretsSet.includes(name) && 'Stored'
              : kind === 'boolean'
                ? config[name] === true && 'Yes'
                : config[name] !== undefined && String(config[name]),
          })),
          { key: 'every', label: 'Checked every', value: `${monitor.intervalSec} s` },
          { key: 'retries', label: 'Failures forgiven', value: String(monitor.retries) },
          { key: 'inverted', label: 'Upside down', value: monitor.inverted && 'Yes' },
          { key: 'section', label: 'Section', value: monitor.section },
          {
            key: 'public',
            label: 'Status page',
            value: monitor.isPublic ? (monitor.publicName ?? 'Shown to visitors') : 'Not shown',
          },
        ].map((item) => ({ ...item, value: item.value || null }))}
      />
    </>
  )
}
