'use client'

import { use } from 'react'

import type { Disks, Drive } from '../types'

import { LocalTime } from '@/components/local-time'
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon } from '@/components/icons'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

import {
  driveHeat,
  FILLING_PERCENT,
  formatCelsius,
  formatPercent,
  formatPowerOn,
  formatSize,
  FULL_PERCENT,
  fullness,
  NOT_REPORTED,
} from '../format'
import { LiveSourceContext, useLive } from '../use-live'
import { LivePage } from './live-page'
import { Disclosure, Fact, LevelNote, Meter, TableBox } from './parts'
import { canFillUp } from './problems'

const KINDS: Record<Drive['kind'], string> = {
  hdd: 'Hard disk',
  ssd: 'SSD',
  nvme: 'NVMe SSD',
  unknown: 'Drive',
}

export function DisksView() {
  const live = useLive('disks')
  return (
    <LivePage
      title="Disks"
      description="Space in use, and the health the drives report about themselves (SMART)."
      live={live}
      skeleton={
        <>
          <p className="text-sm text-muted-foreground">
            Checking the drives. The first time, this can take a minute.
          </p>
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </>
      }
    >
      {({ filesystems, drives }) => (
        <>
          <Filesystems filesystems={filesystems} />
          <section aria-label="Drives" className="grid gap-4">
            <h2 className="font-heading text-lg font-medium">Drives</h2>
            {drives.length === 0 ? (
              <p className="text-sm text-muted-foreground">No drives reported.</p>
            ) : (
              <ul className="stagger grid gap-4 lg:grid-cols-2">
                {drives.map((drive) => (
                  <li key={drive.device} className="min-w-0 animate-item">
                    <DriveCard drive={drive} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </LivePage>
  )
}

function Filesystems({ filesystems }: Pick<Disks, 'filesystems'>) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Space</h2>
        </CardTitle>
        <CardDescription>
          “Filling up” starts at {FILLING_PERCENT}% and “nearly full” at {FULL_PERCENT}%.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {filesystems.length === 0 ? (
          <p className="text-muted-foreground">No file systems reported.</p>
        ) : (
          <ul className="grid gap-5">
            {filesystems.map(({ device, mount, type, total, used, available, usage }) => {
              const level = fullness(canFillUp(type) ? usage : null)
              return (
                <li key={`${device}:${mount}`} className="grid gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span className="min-w-0 font-medium wrap-anywhere">{mount}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      <LevelNote level={level} />
                      {formatPercent(usage)}
                    </span>
                  </div>
                  <Meter label={`${mount}, space used`} value={usage} tone={level.tone} />
                  <div className="flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground tabular-nums">
                    <span className="wrap-anywhere">
                      {device} · {type}
                    </span>
                    <span>
                      {formatSize(used)} of {formatSize(total)} used, {formatSize(available)} free
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function verdict({ smart }: Drive) {
  if (!smart)
    return { Icon: InfoIcon, colour: 'text-muted-foreground', text: 'Health not reported' }
  if (smart.passed === false)
    return { Icon: CircleAlertIcon, colour: 'text-destructive', text: 'Failing: replace it soon' }
  if (smart.warnings.length > 0)
    return { Icon: TriangleAlertIcon, colour: 'text-warning', text: 'Needs attention' }
  if (smart.passed === null)
    return { Icon: InfoIcon, colour: 'text-muted-foreground', text: 'The drive gives no verdict' }
  return { Icon: CircleCheckIcon, colour: 'text-success', text: 'Healthy' }
}

function DriveCard({ drive }: { drive: Drive }) {
  const { device, model, serial, firmware, kind, size, smart, smartError } = drive
  const { isPublic } = use(LiveSourceContext)
  const { Icon, colour, text } = verdict(drive)
  const worn = smart?.wearPercent ?? null
  const wear =
    worn === null ? 'normal' : worn >= 90 ? 'critical' : worn >= 80 ? 'warning' : 'normal'
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>
          <h3 className="wrap-anywhere">{model ?? device}</h3>
        </CardTitle>
        <CardDescription className="wrap-anywhere">
          {KINDS[kind] ?? KINDS.unknown} · {formatSize(size)} · {device}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-1">
          <p className="flex items-center gap-2 font-medium">
            <Icon className={`size-4 shrink-0 ${colour}`} /> {text}
          </p>
          {!smart && smartError && <p className="text-muted-foreground">Reason: {smartError}</p>}
          {smart && smart.warnings.length > 0 && (
            <ul className="list-disc pl-10 wrap-anywhere">
              {smart.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
        <dl className="grid gap-1.5">
          {smart && (
            <>
              <Fact label="Temperature">
                <LevelNote level={driveHeat(smart.celsius, kind)} className="mr-2" />
                {formatCelsius(smart.celsius)}
              </Fact>
              <Fact label="Switched on for">{formatPowerOn(smart.powerOnHours)}</Fact>
              <Fact label="Times switched on">
                {smart.powerCycles?.toLocaleString('en') ?? NOT_REPORTED}
              </Fact>
              {kind !== 'hdd' && (
                <Fact
                  label="Rated life used up"
                  meter={<Meter decorative label="Rated life used up" value={worn} tone={wear} />}
                >
                  <LevelNote
                    level={{
                      tone: wear,
                      label:
                        wear === 'critical'
                          ? 'Worn out soon'
                          : wear === 'warning'
                            ? 'Wearing out'
                            : null,
                    }}
                    className="mr-2"
                  />
                  {formatPercent(worn)}
                </Fact>
              )}
            </>
          )}
          {!isPublic && (
            <>
              <Fact label="Serial number">{serial ?? NOT_REPORTED}</Fact>
              <Fact label="Firmware">{firmware ?? NOT_REPORTED}</Fact>
            </>
          )}
          {smart && (
            <Fact label="Checked">
              <LocalTime value={smart.checkedAt} />
            </Fact>
          )}
        </dl>
        {smart && smart.attributes.length > 0 && (
          <Disclosure summary={`All ${smart.attributes.length} SMART values`}>
            <TableBox label={`SMART values of ${device}`} className="max-h-96">
              <thead className="sticky top-0 bg-card">
                <tr>
                  <th scope="col">ID</th>
                  <th scope="col">Name</th>
                  <th scope="col">Raw</th>
                  <th scope="col">Value</th>
                  <th scope="col">Worst</th>
                  <th scope="col">Limit</th>
                </tr>
              </thead>
              <tbody>
                {smart.attributes.map((attribute, index) => (
                  <tr key={`${attribute.id}:${attribute.name}:${index}`}>
                    <td>{attribute.id ?? '—'}</td>
                    <th scope="row">
                      {attribute.name}
                      {attribute.failing && (
                        <LevelNote
                          level={{ tone: 'critical', label: 'Failing' }}
                          className="ml-2"
                        />
                      )}
                    </th>
                    <td>{attribute.raw}</td>
                    <td>{attribute.value ?? '—'}</td>
                    <td>{attribute.worst ?? '—'}</td>
                    <td>{attribute.threshold ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          </Disclosure>
        )}
      </CardContent>
    </Card>
  )
}
