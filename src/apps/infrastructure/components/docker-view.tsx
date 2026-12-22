'use client'

import { use, useState, type ReactNode } from 'react'

import type { Container, Docker } from '../types'
import type { ContainerFilter } from './lists'
import type { Option } from './filter-bar'

import { TriangleAlertIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

import {
  containerStateLabel,
  formatMemory,
  formatPercent,
  formatSize,
  NOT_REPORTED,
} from '../format'
import { LiveSourceContext, useLive } from '../use-live'
import { Choice, SearchBox } from './filter-bar'
import { groupContainers, hasProblem } from './lists'
import { LivePage } from './live-page'

const FILTERS: Option<ContainerFilter>[] = [
  { value: 'all', label: 'Any state' },
  { value: 'running', label: 'Running' },
  { value: 'problem', label: 'With problems' },
  { value: 'stopped', label: 'Stopped' },
]

export function DockerView() {
  const live = useLive('docker')
  return (
    <LivePage
      title="Docker"
      description="Containers on this machine, grouped by Compose project."
      live={live}
      skeleton={
        <>
          <Skeleton className="h-5 w-72 max-w-full" />
          <Skeleton className="h-8" />
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
        </>
      }
    >
      {(docker) => <Containers docker={docker} />}
    </LivePage>
  )
}

function Containers({ docker }: { docker: Docker }) {
  const { error, version, images, containers } = docker
  const { isPublic } = use(LiveSourceContext)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ContainerFilter>('all')

  if (error) {
    return (
      <Card>
        <CardContent className="flex items-start gap-3">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="grid min-w-0 gap-1">
            <p className="font-medium">Docker cannot be reached</p>
            <p className="text-muted-foreground wrap-anywhere">{error}</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  const groups = groupContainers(containers, query.trim(), filter)
  const running = containers.filter(({ state }) => state === 'running').length

  return (
    <>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm tabular-nums">
        <Total label="Running">
          {running} of {containers.length}
        </Total>
        <Total label="Images">
          {images ? `${images.count}, ${formatSize(images.size)}` : NOT_REPORTED}
        </Total>
        {!isPublic && <Total label="Docker version">{version ?? NOT_REPORTED}</Total>}
      </dl>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SearchBox
          label={isPublic ? 'Search name or project' : 'Search name, image, project or port'}
          value={query}
          onChange={setQuery}
        />
        <Choice label="State" options={FILTERS} value={filter} onChange={setFilter} />
      </div>
      {groups.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {containers.length === 0 ? 'There are no containers.' : 'No matching containers.'}
        </p>
      ) : (
        groups.map(({ project, running: up, containers: members }) => (
          <Card key={project ?? ''}>
            <CardHeader>
              <CardTitle>
                <h2 className="wrap-anywhere">{project ?? 'Without a project'}</h2>
              </CardTitle>
              <CardDescription className="tabular-nums">
                {up} of {members.length} running
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="-my-3 divide-y">
                {members.map((container) => (
                  <ContainerRow key={container.id} container={container} />
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}
    </>
  )
}

function Total({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  )
}

function StateBadge({ container }: { container: Container }) {
  const { state, health } = container
  const label = containerStateLabel(state)
  if (hasProblem(container))
    return (
      <Badge variant={state === 'dead' ? 'destructive-light' : 'warning-light'}>
        <TriangleAlertIcon /> {state === 'running' ? 'Unhealthy' : label}
      </Badge>
    )
  if (state !== 'running') return <Badge variant="secondary">{label}</Badge>
  return (
    <Badge variant="success-light">
      {health === 'healthy'
        ? 'Healthy'
        : health === 'starting'
          ? 'Running, health check pending'
          : label}
    </Badge>
  )
}

function ContainerRow({ container }: { container: Container }) {
  const { name, image, status, state, cpu, memory, memoryLimit, ports } = container
  const stopped = state !== 'running' && cpu === null && memory === null
  return (
    <li className="grid gap-x-6 gap-y-2 py-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.4fr)]">
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">{name}</p>
        {image && <p className="text-xs text-muted-foreground wrap-anywhere">{image}</p>}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-1">
        <StateBadge container={container} />
        <p className="text-xs text-muted-foreground wrap-anywhere">{status}</p>
      </div>
      <dl className="grid content-start gap-0.5 text-xs tabular-nums">
        {!stopped && (
          <>
            <Small label="CPU">{formatPercent(cpu, 1)}</Small>
            <Small label="Memory">
              {formatMemory(memory)}
              {memory !== null && memoryLimit !== null && ` of ${formatMemory(memoryLimit)}`}
            </Small>
          </>
        )}
        {ports.length > 0 && <Small label="Ports">{[...new Set(ports)].join(', ')}</Small>}
      </dl>
    </li>
  )
}

function Small({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-14 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  )
}
