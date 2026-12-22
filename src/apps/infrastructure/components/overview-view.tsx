'use client'

import type { ReactNode } from 'react'

import type { IconType } from '@/components/icons'
import type { Gpu, Metrics } from '../types'

import {
  CpuIcon,
  GaugeIcon,
  HardDriveIcon,
  MonitorIcon,
  NetworkIcon,
  ThermometerIcon,
} from '@/components/icons'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import {
  formatCelsius,
  formatClock,
  formatMemory,
  formatPercent,
  formatRate,
  formatSize,
  formatUptime,
  fullness,
  NOT_REPORTED,
  plausibleLimit,
  sensorHeat,
} from '../format'
import { useLive } from '../use-live'
import { HistoryCharts } from './history-charts'
import { LivePage } from './live-page'
import { Fact, LevelNote, Meter, TableBox } from './parts'
import { ProblemList } from './problem-list'
import { findProblems, uncheckedTopics } from './problems'

/** The overview only looks for problems here, so once a minute is enough. */
const RARELY = 60_000

export function OverviewView() {
  const live = useLive('metrics')
  const disks = useLive('disks', RARELY)
  const docker = useLive('docker', RARELY)
  const services = useLive('services', RARELY)
  const host = live.data?.host

  const refresh = () => {
    for (const topic of [live, disks, docker, services]) topic.refresh()
  }

  return (
    <LivePage
      title="Overview"
      description={
        host ? (
          <>
            {host.name && (
              <>
                <span className="font-medium text-foreground">{host.name}</span> ·{' '}
              </>
            )}
            {host.os} · up {formatUptime(host.uptimeSeconds)}
          </>
        ) : (
          <span className="inline-block h-4 w-64 max-w-full rounded-md bg-muted align-middle" />
        )
      }
      live={{ ...live, refresh }}
      skeleton={<OverviewSkeleton />}
    >
      {(metrics) => (
        <>
          <ProblemList
            problems={findProblems({
              disks: disks.data,
              docker: docker.data,
              services: services.data,
            })}
            unchecked={uncheckedTopics({ disks, containers: docker, services })}
            checking={[disks, docker, services].some(
              ({ data, error, ended }) => !data && !error && !ended,
            )}
          />
          <div className="stagger grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <CpuCard cpu={metrics.cpu} />
            <MemoryCard memory={metrics.memory} />
            <GpuCard gpus={metrics.gpus} />
          </div>
          <HistoryCharts
            history={metrics.history}
            memoryTotal={metrics.memory.total}
            hasGpu={metrics.gpus.length > 0}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <HeatCard temperatures={metrics.temperatures} fans={metrics.fans} />
            <div className="grid min-w-0 content-start gap-4">
              <NetworkCard network={metrics.network} />
              <DiskIoCard diskIo={metrics.diskIo} />
            </div>
          </div>
        </>
      )}
    </LivePage>
  )
}

function Panel({
  icon: Icon,
  title,
  className,
  children,
}: {
  icon: IconType
  title: string
  className?: string
  children: ReactNode
}) {
  return (
    <Card className={cn('min-w-0', className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="size-4 text-muted-foreground" />
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
    </Card>
  )
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>
}

/** The main number of a card; unknown values are written small, as they are words. */
function Headline({ value, note }: { value: string; note?: ReactNode }) {
  return (
    <p className="flex h-9 items-baseline gap-2">
      <span
        className={
          value === NOT_REPORTED
            ? 'text-base text-muted-foreground'
            : 'text-3xl font-semibold tracking-tight tabular-nums'
        }
      >
        {value}
      </span>
      {note && <span className="text-muted-foreground tabular-nums">{note}</span>}
    </p>
  )
}

function CpuCard({ cpu }: { cpu: Metrics['cpu'] }) {
  const { model, cores, usage, perCore, load, frequencies } = cpu
  const average = frequencies.length
    ? frequencies.reduce((sum, value) => sum + value, 0) / frequencies.length
    : null
  return (
    <Panel icon={CpuIcon} title="CPU" className="animate-item">
      <div className="grid gap-2">
        <Headline value={formatPercent(usage)} note={usage === null ? null : 'in use'} />
        <Meter label="CPU usage" value={usage} />
      </div>
      {perCore.length > 0 && (
        <ul
          aria-label="Usage per core"
          className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-x-4 gap-y-2 text-xs"
        >
          {perCore.map((value, core) => (
            <li key={core} className="grid gap-1">
              <span className="flex justify-between text-muted-foreground">
                Core {core + 1} <span className="tabular-nums">{formatPercent(value)}</span>
              </span>
              <Meter label={`Core ${core + 1}`} value={value} className="h-1" />
            </li>
          ))}
        </ul>
      )}
      <dl className="grid gap-1.5">
        <Fact label="Model">{model || NOT_REPORTED}</Fact>
        <Fact label="Clock">
          {average === null
            ? NOT_REPORTED
            : `${formatClock(average)}, fastest ${formatClock(Math.max(...frequencies))}`}
        </Fact>
        <Fact label="Load, 1 / 5 / 15 min">
          {load.map((value) => value.toFixed(2)).join(' / ')}
        </Fact>
      </dl>
      <p className="text-xs text-muted-foreground">
        A load of {cores} means every core is fully busy. Higher means work is waiting.
      </p>
    </Panel>
  )
}

function MemoryCard({ memory }: { memory: Metrics['memory'] }) {
  const { total, used, available, cached, swapTotal, swapUsed } = memory
  const usage = total > 0 ? (used / total) * 100 : null
  const swap = swapTotal > 0 ? (swapUsed / swapTotal) * 100 : null
  const level = fullness(usage)
  return (
    <Panel icon={GaugeIcon} title="Memory" className="animate-item">
      <div className="grid gap-2">
        <Headline
          value={formatPercent(usage)}
          note={
            <>
              {formatMemory(used)} of {formatMemory(total)}
            </>
          }
        />
        <Meter label="Memory used" value={usage} tone={level.tone} />
        <LevelNote level={level} />
      </div>
      <dl className="grid gap-1.5">
        <Fact label="Available">{formatMemory(available)}</Fact>
        <Fact label="File cache">{formatMemory(cached)}</Fact>
        <Fact
          label="Swap"
          meter={swap !== null && <Meter decorative label="Swap used" value={swap} />}
        >
          {swap === null
            ? 'none set up'
            : `${formatMemory(swapUsed)} of ${formatMemory(swapTotal)}`}
        </Fact>
      </dl>
      <p className="text-xs text-muted-foreground">
        The file cache is given back when programs need it. Swap is disk space used as slow, extra
        memory.
      </p>
    </Panel>
  )
}

function GpuCard({ gpus }: { gpus: Gpu[] }) {
  return (
    <Panel icon={MonitorIcon} title="GPU" className="animate-item">
      {gpus.length === 0 && <Nothing>No graphics card reported.</Nothing>}
      {gpus.map((gpu, index) => {
        const { name, usage, memoryUsed, memoryTotal, celsius, watts } = gpu
        const memory = memoryUsed !== null && memoryTotal ? (memoryUsed / memoryTotal) * 100 : null
        return (
          <section
            key={index}
            aria-label={name}
            className="grid gap-4 not-first:border-t not-first:pt-4"
          >
            <div className="grid gap-2">
              <Headline value={formatPercent(usage)} note={usage === null ? 'usage' : 'in use'} />
              <Meter label={`${name}, usage`} value={usage} />
            </div>
            <dl className="grid gap-1.5">
              <Fact label="Model">{name}</Fact>
              <Fact
                label="Memory"
                meter={
                  memory !== null && (
                    <Meter decorative label={`${name}, memory used`} value={memory} />
                  )
                }
              >
                {memoryUsed === null && memoryTotal === null
                  ? NOT_REPORTED
                  : `${formatMemory(memoryUsed)} of ${formatMemory(memoryTotal)}`}
              </Fact>
              <Fact label="Temperature">
                <LevelNote level={sensorHeat(celsius)} className="mr-2" />
                {formatCelsius(celsius)}
              </Fact>
              <Fact label="Power">
                {watts === null ? NOT_REPORTED : `${watts.toFixed(watts < 10 ? 1 : 0)} W`}
              </Fact>
            </dl>
          </section>
        )
      })}
    </Panel>
  )
}

function HeatCard({ temperatures, fans }: Pick<Metrics, 'temperatures' | 'fans'>) {
  return (
    <Panel icon={ThermometerIcon} title="Temperatures and fans">
      {temperatures.length === 0 ? (
        <Nothing>No temperature sensors reported.</Nothing>
      ) : (
        <ul className="grid gap-3">
          {temperatures.map(({ sensor, label, celsius, critical }, index) => {
            const limit = plausibleLimit(critical)
            const level = sensorHeat(celsius, critical)
            return (
              <li key={`${sensor}:${label}:${index}`} className="grid gap-1.5">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 wrap-anywhere">
                    {label} <span className="text-xs text-muted-foreground">{sensor}</span>
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                    <LevelNote level={level} className="self-center" />
                    {formatCelsius(celsius)}
                    <span className="w-20 text-right text-xs text-muted-foreground">
                      {limit === null ? 'no limit' : `limit ${Math.round(limit)} °C`}
                    </span>
                  </span>
                </div>
                <Meter
                  decorative
                  label={label}
                  value={(celsius / (limit ?? 100)) * 100}
                  tone={level.tone}
                  className="h-1"
                />
              </li>
            )
          })}
        </ul>
      )}
      {temperatures.length > 0 && (
        <p className="text-xs text-muted-foreground">
          “Warm” starts 20° below a sensor’s limit and “hot” 5° below it. Sensors without a limit
          count as warm from 75 °C and hot from 90 °C.
        </p>
      )}
      {fans.length === 0 ? (
        <Nothing>No fans reported.</Nothing>
      ) : (
        <dl className="grid gap-1.5 border-t pt-4">
          {fans.map(({ sensor, label, rpm }, index) => (
            <Fact
              key={`${sensor}:${label}:${index}`}
              label={
                <>
                  {label} <span className="text-xs">{sensor}</span>
                </>
              }
            >
              {rpm === 0 ? 'standing still' : `${rpm.toLocaleString('en')} rpm`}
            </Fact>
          ))}
        </dl>
      )}
    </Panel>
  )
}

function NetworkCard({ network }: Pick<Metrics, 'network'>) {
  return (
    <Panel icon={NetworkIcon} title="Network">
      {network.length === 0 ? (
        <Nothing>No network connections reported.</Nothing>
      ) : (
        <TableBox label="Network">
          <thead>
            <tr>
              <th scope="col">Connection</th>
              <th scope="col">Receiving</th>
              <th scope="col">Sending</th>
              <th scope="col">Received in total</th>
              <th scope="col">Sent in total</th>
            </tr>
          </thead>
          <tbody>
            {network.map(({ name, receiveRate, sendRate, receivedBytes, sentBytes }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td className="min-w-24">{formatRate(receiveRate)}</td>
                <td className="min-w-24">{formatRate(sendRate)}</td>
                <td>{formatSize(receivedBytes)}</td>
                <td>{formatSize(sentBytes)}</td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}
    </Panel>
  )
}

function DiskIoCard({ diskIo }: Pick<Metrics, 'diskIo'>) {
  return (
    <Panel icon={HardDriveIcon} title="Disk activity">
      {diskIo.length === 0 ? (
        <Nothing>No disks reported.</Nothing>
      ) : (
        <TableBox label="Disk activity">
          <thead>
            <tr>
              <th scope="col">Drive</th>
              <th scope="col">Reading</th>
              <th scope="col">Writing</th>
              <th scope="col">Time busy</th>
            </tr>
          </thead>
          <tbody>
            {diskIo.map(({ name, readRate, writeRate, busy }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td className="min-w-24">{formatRate(readRate)}</td>
                <td className="min-w-24">{formatRate(writeRate)}</td>
                <td className="min-w-20">{formatPercent(busy)}</td>
              </tr>
            ))}
          </tbody>
        </TableBox>
      )}
    </Panel>
  )
}

function OverviewSkeleton() {
  return (
    <>
      <Skeleton className="h-11 rounded-xl" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </>
  )
}
