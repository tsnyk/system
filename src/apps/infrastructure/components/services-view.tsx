'use client'

import { memo, use, useDeferredValue, useMemo, useState } from 'react'

import type { Services, Unit } from '../types'
import type { UnitFilter } from './lists'
import type { Option } from './filter-bar'

import { CircleAlertIcon, TriangleAlertIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { EmptyState, Filters } from '@/components/shell/page'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '@/lib/format'

import { formatMemory, NOT_REPORTED, unitStateLabel } from '../format'
import { LiveSourceContext, useLive } from '../use-live'
import { Choice, SearchBox } from './filter-bar'
import { filterUnits } from './lists'
import { LivePage } from './live-page'

const TYPES: Option<Unit['type'] | 'all'>[] = [
  { value: 'service', label: 'Services' },
  { value: 'timer', label: 'Timers' },
  { value: 'socket', label: 'Sockets' },
  { value: 'mount', label: 'Mounts' },
  { value: 'target', label: 'Targets' },
  { value: 'path', label: 'Paths' },
  { value: 'swap', label: 'Swap' },
  { value: 'all', label: 'All types' },
]
/** The other types are not sent to the public page. */
const PUBLIC_TYPES = TYPES.filter(({ value }) => ['service', 'timer', 'all'].includes(value))
const FILTERS: Option<UnitFilter>[] = [
  { value: 'all', label: 'Any state' },
  { value: 'failed', label: 'Failed' },
  { value: 'active', label: 'Active' },
  { value: 'changing', label: 'Starting or stopping' },
  { value: 'inactive', label: 'Not running' },
]

export function ServicesView() {
  const live = useLive('services')
  return (
    <LivePage
      title="Services"
      live={live}
      skeleton={
        <>
          <Skeleton className="h-10 max-w-sm rounded-full" />
          <Skeleton className="h-96 rounded-2xl" />
        </>
      }
    >
      {(services) => <Units services={services} />}
    </LivePage>
  )
}

function Units({ services }: { services: Services }) {
  const { error, units, systemState } = services
  const { isPublic } = use(LiveSourceContext)
  const [query, setQuery] = useState('')
  const [type, setType] = useState<Unit['type'] | 'all'>('service')
  const [filter, setFilter] = useState<UnitFilter>('all')
  // Typing stays quick; the long list follows.
  const search = useDeferredValue(query)
  const shown = useMemo(
    () => filterUnits(units, search.trim(), type, filter),
    [units, search, type, filter],
  )
  const failed = units.filter(({ active }) => active === 'failed')

  if (error) {
    return (
      <Card>
        <CardContent className="flex items-start gap-3">
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="grid min-w-0 gap-1">
            <p className="font-medium">The services cannot be read</p>
            <p className="text-muted-foreground wrap-anywhere">{error}</p>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      {failed.length > 0 && (
        <p className="flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm">
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span className="min-w-0 wrap-anywhere">
            <span className="font-medium">{failed.length} failed:</span>{' '}
            {failed.map(({ name }) => name).join(', ')}
          </span>
        </p>
      )}
      <div className="grid gap-2">
        <Filters
          search={
            <SearchBox label="Search name or description" value={query} onChange={setQuery} />
          }
          activeCount={(type === 'service' ? 0 : 1) + (filter === 'all' ? 0 : 1)}
        >
          <Choice
            label="Type"
            options={isPublic ? PUBLIC_TYPES : TYPES}
            value={type}
            onChange={setType}
          />
          <Choice label="State" options={FILTERS} value={filter} onChange={setFilter} />
        </Filters>
        <p className="text-sm text-muted-foreground tabular-nums">
          {shown.length} of {units.length} shown
          {systemState && ` · system state: ${systemState}`}
        </p>
      </div>
      {shown.length === 0 ? (
        <EmptyState title="Nothing matches." />
      ) : (
        <Card className="py-0">
          <ul className="divide-y">
            {shown.map((unit) => (
              <UnitRow key={unit.name} unit={unit} />
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

const sameUnit = ({ unit: a }: { unit: Unit }, { unit: b }: { unit: Unit }) =>
  (Object.keys(a) as (keyof Unit)[]).every((key) => a[key] === b[key])

const COLOURS: Partial<Record<Unit['active'], 'destructive-light' | 'success-light'>> = {
  failed: 'destructive-light',
  active: 'success-light',
}

/** Rows redraw only when their unit changed, and the browser skips those out of sight. */
const UnitRow = memo(function UnitRow({ unit }: { unit: Unit }) {
  const { name, description, type, load, active, sub, memory, since, nextRun } = unit
  return (
    <li className="grid gap-x-6 gap-y-1 px-4 py-3 sm:px-5 [contain-intrinsic-size:auto_4rem] [content-visibility:auto] md:grid-cols-[minmax(0,1fr)_9rem_15rem] md:items-center">
      <div className="min-w-0">
        <p className="font-medium wrap-anywhere">{name}</p>
        <p className="text-xs text-muted-foreground wrap-anywhere">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Badge variant={COLOURS[active] ?? 'secondary'} title={`${active} (${sub})`}>
          {active === 'failed' && <CircleAlertIcon />}
          {unitStateLabel(unit)}
        </Badge>
        {load !== 'loaded' && <Badge variant="outline">{load}</Badge>}
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {since && <span className="block">Since {formatDate(since)}</span>}
        {type === 'timer' && (
          <span className="block">Next run: {nextRun ? formatDate(nextRun) : 'none planned'}</span>
        )}
        {type === 'service' && active === 'active' && (
          <span className="block">
            Memory: {memory === null ? NOT_REPORTED : formatMemory(memory)}
          </span>
        )}
      </p>
    </li>
  )
}, sameUnit)
