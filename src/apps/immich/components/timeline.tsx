'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CircleAlertIcon, ImagesIcon, RotateCcwIcon } from '@/components/icons'
import { EmptyState, ErrorState } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { dayLabel, formatCount, localDay, monthLabel } from '../format'
import { bucketsUrl, bucketUrl, type TimelineFilter } from '../href'
import { estimateHeight } from '../layout'
import { SIZES } from '../view'
import type { TimeBucket, TimeBucketAssets } from '../types'
import { useCollection, type CollectionMode } from './collection'
import { RELOAD_EVENT } from './trash-actions'
import { useImmichView } from './view-context'
import {
  GAP,
  JustifiedRows,
  rowHeightFor,
  useWidth,
  type GridAsset,
  type TileHandlers,
} from './photo-grid'

type Month =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; items: GridAsset[] }

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error?.message ?? 'Immich could not be reached.')
  return body as T
}

/** A month of Immich's column-wise answer, as tiles. */
export function toGridAssets(bucket: TimeBucketAssets): (GridAsset & { day: string })[] {
  return bucket.id.map((id, i) => ({
    id,
    ratio: bucket.ratio[i] ?? 1,
    isFavorite: bucket.isFavorite[i] ?? false,
    isImage: bucket.isImage[i] ?? true,
    duration: bucket.duration[i] ?? null,
    day: localDay(bucket.fileCreatedAt[i], bucket.localOffsetHours[i]),
  }))
}

/**
 * The library month by month, newest first. Months load as they scroll into view, so even a large
 * library opens at once.
 */
export function Timeline(props: TimelineProps) {
  // Starts over when the page says so, such as after the trash was emptied.
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const reload = () => setVersion((n) => n + 1)
    window.addEventListener(RELOAD_EVENT, reload)
    return () => window.removeEventListener(RELOAD_EVENT, reload)
  }, [])
  return <TimelineView key={version} {...props} />
}

interface TimelineProps {
  filter: TimelineFilter
  mode: CollectionMode
  empty: { title: string; description: string }
}

function TimelineView({ filter, mode, empty }: TimelineProps) {
  const [buckets, setBuckets] = useState<TimeBucket[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [months, setMonths] = useState<Record<string, Month>>({})
  const [attempt, setAttempt] = useState(0)
  const [ref, width] = useWidth<HTMLDivElement>()
  const filterKey = JSON.stringify(filter)

  useEffect(() => {
    const controller = new AbortController()
    getJson<TimeBucket[]>(bucketsUrl(JSON.parse(filterKey)), controller.signal)
      .then((list) => {
        setBuckets(list)
        setError(null)
      })
      .catch((reason: Error) => reason.name !== 'AbortError' && setError(reason.message))
    return () => controller.abort()
  }, [filterKey, attempt])

  const requested = useRef(new Set<string>())
  const load = useCallback(
    (timeBucket: string) => {
      if (requested.current.has(timeBucket)) return
      requested.current.add(timeBucket)
      setMonths((current) => ({ ...current, [timeBucket]: { status: 'loading' } }))
      getJson<TimeBucketAssets>(bucketUrl(JSON.parse(filterKey), timeBucket))
        .then((data) =>
          setMonths((current) => ({
            ...current,
            [timeBucket]: { status: 'ok', items: toGridAssets(data) },
          })),
        )
        .catch((reason: Error) => {
          requested.current.delete(timeBucket)
          setMonths((current) => ({
            ...current,
            [timeBucket]: { status: 'error', message: reason.message },
          }))
        })
    },
    [filterKey],
  )

  // Every loaded photo in order, for the viewer and for choosing a range.
  const all = useMemo(
    () =>
      (buckets ?? []).flatMap(({ timeBucket }) => {
        const month = months[timeBucket]
        return month?.status === 'ok' ? month.items : []
      }),
    [buckets, months],
  )
  const collection = useCollection(mode, all)

  if (error) {
    return (
      <ErrorState
        title="The photos could not be loaded"
        description={error}
        action={
          <Button onClick={() => setAttempt((n) => n + 1)}>
            <RotateCcwIcon /> Try again
          </Button>
        }
      />
    )
  }

  if (!buckets) {
    return (
      <div ref={ref} className="grid gap-3" aria-busy aria-label="Loading photos">
        <Skeleton className="h-6 w-40 rounded-md" />
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 18 }, (_, i) => (
            <Skeleton key={i} className="aspect-square rounded-md" />
          ))}
        </div>
      </div>
    )
  }

  if (buckets.length === 0) {
    return <EmptyState icon={<ImagesIcon />} title={empty.title} description={empty.description} />
  }

  return (
    <div ref={ref} className="grid gap-6">
      {buckets.map((bucket) => (
        <MonthSection
          key={bucket.timeBucket}
          bucket={bucket}
          month={months[bucket.timeBucket]}
          width={width}
          apply={collection.apply}
          handlers={collection.handlers}
          onVisible={load}
          onRetry={(timeBucket) => load(timeBucket)}
        />
      ))}
      {collection.tools}
    </div>
  )
}

function MonthSection({
  bucket,
  month,
  width,
  apply,
  handlers,
  onVisible,
  onRetry,
}: {
  bucket: TimeBucket
  month: Month | undefined
  width: number
  apply: (items: GridAsset[]) => GridAsset[]
  handlers: TileHandlers
  onVisible: (timeBucket: string) => void
  onRetry: (timeBucket: string) => void
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = ref.current
    if (!element || month) return
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && onVisible(bucket.timeBucket),
      { rootMargin: '1200px 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [bucket.timeBucket, month, onVisible])

  const view = useImmichView()
  const rowHeight = rowHeightFor(width, SIZES[view.size].scale)
  const days = useMemo(() => {
    if (month?.status !== 'ok') return []
    const items = apply(month.items) as (GridAsset & { day: string })[]
    // Grouped by month only: the whole month is one block.
    if (view.group === 'month') return items.length ? [['', items] as const] : []
    const groups = new Map<string, GridAsset[]>()
    for (const item of items) {
      const list = groups.get(item.day) ?? []
      list.push(item)
      groups.set(item.day, list)
    }
    return [...groups]
  }, [month, apply, view.group])

  const label = monthLabel(bucket.timeBucket)
  if (month?.status === 'ok' && days.length === 0) return null
  const byDay = view.group === 'day'

  return (
    <section ref={ref} aria-label={label} className={cn('grid', byDay ? 'gap-5' : 'gap-3')}>
      {byDay ? (
        // Days stand on their own; the month is only named for screen readers.
        <h2 className="sr-only">{label}</h2>
      ) : (
        <h2 className="glass sticky top-[calc(var(--safe-top)+5rem)] z-10 w-fit rounded-full px-3.5 py-1 type-card-title">
          {label}
          <span className="ml-2 type-caption text-muted-foreground">
            {formatCount(bucket.count, 'item')}
          </span>
        </h2>
      )}
      {month?.status === 'ok' ? (
        <div className={cn('grid', byDay ? 'gap-6' : 'gap-4')}>
          {days.map(([day, items]) => (
            <div key={day || 'month'} className="grid gap-2">
              {day &&
                (byDay ? (
                  <h3 className="glass sticky top-[calc(var(--safe-top)+5rem)] z-10 w-fit rounded-full px-3.5 py-1 type-card-title">
                    {dayLabel(day)}
                    <span className="ml-2 type-caption text-muted-foreground">
                      {formatCount(items.length, 'item')}
                    </span>
                  </h3>
                ) : (
                  <h3 className="type-caption font-medium text-muted-foreground">
                    {dayLabel(day)}
                  </h3>
                ))}
              <JustifiedRows items={[...items]} width={width} handlers={handlers} />
            </div>
          ))}
        </div>
      ) : month?.status === 'error' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[18px] border bg-card p-4 text-sm">
          <CircleAlertIcon className="size-5 text-destructive" />
          <span className="flex-1">{month.message}</span>
          <Button variant="outline" onClick={() => onRetry(bucket.timeBucket)}>
            <RotateCcwIcon /> Try again
          </Button>
        </div>
      ) : (
        <Skeleton
          className="rounded-md"
          style={{ height: estimateHeight(bucket.count, { width, rowHeight, gap: GAP }) }}
        />
      )}
    </section>
  )
}
