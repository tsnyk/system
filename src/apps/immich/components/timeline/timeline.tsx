'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  CalendarIcon,
  CheckIcon,
  CircleAlertIcon,
  ImagesIcon,
  RotateCcwIcon,
} from '@/components/icons'
import { EmptyState, ErrorState } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { dayLabel, formatCount, localDay, monthLabel } from '../../format'
import { bucketsUrl, bucketUrl, type TimelineFilter } from '../../href'
import { estimateHeight } from './justify'
import { SIZES } from '../../view'
import type { TimeBucket, TimeBucketAssets } from '../../types'
import { useCollection, type CollectionContext, type CollectionMode } from '../collection'
import { RELOAD_EVENT } from '../events'
import { MONTH_ATTRIBUTE, Scrubber } from './scrubber'
import { getJson } from '../use-data'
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

/** A month of Immich's column-wise answer, as tiles. */
export function toGridAssets(bucket: TimeBucketAssets): (GridAsset & { day: string })[] {
  return bucket.id.map((id, i) => ({
    id,
    ratio: bucket.ratio[i] ?? 1,
    isFavorite: bucket.isFavorite[i] ?? false,
    isImage: bucket.isImage[i] ?? true,
    duration: bucket.duration[i] ?? null,
    version: bucket.thumbhash[i] ?? undefined,
    ownerId: bucket.ownerId?.[i],
    stack: bucket.stack?.[i]
      ? { id: bucket.stack[i]![0], count: Number(bucket.stack[i]![1]) }
      : null,
    liveVideoId: bucket.livePhotoVideoId?.[i] ?? null,
    day: localDay(bucket.fileCreatedAt[i], bucket.localOffsetHours[i]),
  }))
}

interface TimelineProps {
  filter: TimelineFilter
  mode: CollectionMode
  empty: { title: string; description: string; action?: React.ReactNode }
  /** The album or person of the page, for the actions that belong to it. */
  context?: CollectionContext
  /** Opens at this day (YYYY-MM-DD), and points at this photo. */
  focus?: { at: string; photo?: string }
}

type Months = Record<string, Month>

/** Does the work on the list, a few at a time. */
async function inTurn<T>(list: T[], work: (item: T) => Promise<void>) {
  const queue = [...list]
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item)
    }),
  )
}

/** From this many months on, the bar for moving through them is worth its place. */
const SCRUBBER_FROM = 3

/**
 * The library month by month, newest first. Months load as they scroll into view, so even a large
 * library opens at once.
 */
export function Timeline({ filter, mode, empty, context, focus }: TimelineProps) {
  const [buckets, setBuckets] = useState<TimeBucket[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [months, setMonths] = useState<Months>({})
  const [attempt, setAttempt] = useState(0)
  const [target, setTarget] = useState(focus ?? null)
  const [ref, width] = useWidth<HTMLDivElement>()
  const filterKey = JSON.stringify(filter)

  useEffect(() => {
    const controller = new AbortController()
    getJson<TimeBucket[]>(bucketsUrl(JSON.parse(filterKey)), { signal: controller.signal })
      .then((list) => {
        setBuckets(list)
        setError(null)
      })
      .catch((reason: Error) => reason.name !== 'AbortError' && setError(reason.message))
    return () => controller.abort()
  }, [filterKey, attempt])

  const readMonth = useCallback(
    async (timeBucket: string): Promise<Month> => ({
      status: 'ok',
      items: toGridAssets(
        await getJson<TimeBucketAssets>(bucketUrl(JSON.parse(filterKey), timeBucket)),
      ),
    }),
    [filterKey],
  )

  const requested = useRef(new Set<string>())
  const load = useCallback(
    async (timeBucket: string) => {
      if (requested.current.has(timeBucket)) return
      requested.current.add(timeBucket)
      setMonths((current) => ({ ...current, [timeBucket]: { status: 'loading' } }))
      try {
        const month = await readMonth(timeBucket)
        setMonths((current) => ({ ...current, [timeBucket]: month }))
      } catch (reason) {
        requested.current.delete(timeBucket)
        setMonths((current) => ({
          ...current,
          [timeBucket]: { status: 'error', message: (reason as Error).message },
        }))
      }
    },
    [readMonth],
  )

  // Every loaded photo in order, for the viewer and for choosing a range.
  const all = useMemo(() => inOrder(buckets, months), [buckets, months])

  const loadAll = useCallback(async () => {
    const loaded: Months = { ...months }
    await inTurn(
      (buckets ?? []).filter(({ timeBucket }) => loaded[timeBucket]?.status !== 'ok'),
      async ({ timeBucket }) => {
        loaded[timeBucket] = await readMonth(timeBucket)
        requested.current.add(timeBucket)
      },
    )
    setMonths(loaded)
    return inOrder(buckets, loaded)
  }, [buckets, months, readMonth])

  const collection = useCollection(mode, all, { ...context, loadAll })
  const { reset } = collection

  // Photos moved, came or went: reads the months on the page again and swaps them in one go, so
  // nothing jumps. What is not loaded yet is read when it scrolls into view, as always.
  useEffect(() => {
    let run = 0
    const reload = async () => {
      const mine = ++run
      try {
        const list = await getJson<TimeBucket[]>(bucketsUrl(JSON.parse(filterKey)))
        const fresh: Months = {}
        await inTurn(
          list.filter(({ timeBucket }) => requested.current.has(timeBucket)),
          async ({ timeBucket }) => {
            fresh[timeBucket] = await readMonth(timeBucket)
          },
        )
        if (mine !== run) return
        requested.current = new Set(Object.keys(fresh))
        setBuckets(list)
        setMonths(fresh)
        setError(null)
        reset()
      } catch (reason) {
        if (mine === run) setError((reason as Error).message)
      }
    }
    window.addEventListener(RELOAD_EVENT, reload)
    return () => {
      run = -1
      window.removeEventListener(RELOAD_EVENT, reload)
    }
  }, [filterKey, readMonth, reset])

  const jump = useCallback((timeBucket: string) => {
    document
      .querySelector(`[${MONTH_ATTRIBUTE}="${timeBucket}"]`)
      ?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])

  // Goes to the asked day: first its month, then the day or photo once that has loaded.
  const targetBucket = target && buckets ? nearestBucket(buckets, target.at) : null
  const targetReady = targetBucket !== null && months[targetBucket]?.status === 'ok'
  useEffect(() => {
    if (!targetBucket || !width) return
    jump(targetBucket)
    void Promise.resolve().then(() => load(targetBucket))
  }, [targetBucket, width, jump, load])
  useEffect(() => {
    if (!target || !targetReady) return
    const frame = requestAnimationFrame(() => {
      const tile = target.photo && document.querySelector(`[data-photo="${target.photo}"]`)
      const day = document.querySelector(`[data-day="${target.at}"]`)
      if (tile) {
        tile.scrollIntoView({ block: 'center', behavior: 'instant' })
        tile.querySelector('button')?.focus({ preventScroll: true })
      } else day?.scrollIntoView({ block: 'start', behavior: 'instant' })
      setTarget(null)
    })
    return () => cancelAnimationFrame(frame)
  }, [target, targetReady])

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

  // Also once the last photo has been moved away here.
  const allLoaded = buckets.every(({ timeBucket }) => months[timeBucket]?.status === 'ok')
  if (buckets.length === 0 || (allLoaded && collection.total === 0)) {
    return (
      <>
        <EmptyState
          icon={<ImagesIcon />}
          title={empty.title}
          description={empty.description}
          action={empty.action}
        />
        {collection.tools}
      </>
    )
  }

  const long = buckets.length >= SCRUBBER_FROM

  return (
    <div className={cn('grid gap-6', long && 'pr-4 pointer-coarse:pr-5')}>
      {long && <GoToDate buckets={buckets} onGo={(at) => setTarget({ at })} />}
      <div ref={ref} className="grid min-w-0 gap-6">
        {buckets.map((bucket) => (
          <MonthSection
            key={bucket.timeBucket}
            bucket={bucket}
            month={months[bucket.timeBucket]}
            width={width}
            apply={collection.apply}
            handlers={collection.handlers}
            onVisible={load}
            onRetry={load}
          />
        ))}
      </div>
      {long && <Scrubber buckets={buckets} onJump={jump} />}
      {collection.tools}
    </div>
  )
}

function inOrder(buckets: TimeBucket[] | null, months: Months): GridAsset[] {
  return (buckets ?? []).flatMap(({ timeBucket }) => {
    const month = months[timeBucket]
    return month?.status === 'ok' ? month.items : []
  })
}

/** The month of this day, or the one closest to it. */
export function nearestBucket(buckets: TimeBucket[], day: string): string | null {
  const wanted = Date.parse(`${day.slice(0, 7)}-01T00:00:00Z`)
  if (Number.isNaN(wanted)) return null
  let best: string | null = null
  let distance = Infinity
  for (const { timeBucket } of buckets) {
    const away = Math.abs(Date.parse(`${timeBucket.slice(0, 10)}T00:00:00Z`) - wanted)
    if (away < distance) {
      best = timeBucket
      distance = away
    }
  }
  return best
}

function GoToDate({ buckets, onGo }: { buckets: TimeBucket[]; onGo: (day: string) => void }) {
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState('')
  const months = buckets.map(({ timeBucket }) => timeBucket.slice(0, 7)).sort()
  return (
    <div className="flex justify-end">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button variant="ghost" />}>
          <CalendarIcon /> Go to a date
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64">
          <form
            className="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (!day) return
              setOpen(false)
              onGo(day)
            }}
          >
            <Input
              type="date"
              aria-label="Date"
              required
              min={`${months[0]}-01`}
              max={`${months.at(-1)}-31`.replace(/-31$/, `-${lastDay(months.at(-1)!)}`)}
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
            <Button type="submit">Go</Button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
}

const lastDay = (month: string) =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()

/** Chooses all photos below a heading. */
function SelectAllOf({
  label,
  items,
  handlers,
}: {
  label: string
  items: readonly GridAsset[]
  handlers: TileHandlers
}) {
  const { selected, selecting, onSelectMany } = handlers
  if (!onSelectMany || items.length === 0) return null
  const on = items.every((item) => selected.has(item.id))
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${on ? 'Unselect' : 'Select'} everything of ${label}`}
      onClick={() =>
        onSelectMany(
          items.map((item) => item.id),
          !on,
        )
      }
      className={cn(
        'touch-target relative flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-opacity duration-150 outline-none focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring',
        on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50',
        !selecting && 'opacity-0 group-hover/heading:opacity-100 pointer-coarse:opacity-60',
      )}
    >
      {on && <CheckIcon className="size-3.5" />}
    </button>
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
  const loaded = useMemo(() => (month?.status === 'ok' ? apply(month.items) : null), [month, apply])
  const days = useMemo(() => {
    const items = (loaded ?? []) as (GridAsset & { day: string })[]
    // Grouped by month only: the whole month is one block.
    if (view.group === 'month') return items.length ? [['', items] as const] : []
    const groups = new Map<string, GridAsset[]>()
    for (const item of items) {
      const list = groups.get(item.day) ?? []
      list.push(item)
      groups.set(item.day, list)
    }
    return [...groups]
  }, [loaded, view.group])

  const label = monthLabel(bucket.timeBucket)
  if (month?.status === 'ok' && days.length === 0) return null
  const byDay = view.group === 'day'

  return (
    <section
      ref={ref}
      aria-label={label}
      data-month={bucket.timeBucket}
      className={cn(
        'grid scroll-mt-[calc(var(--safe-top)+var(--bar-top,5rem))]',
        byDay ? 'gap-5' : 'gap-3',
      )}
    >
      {byDay ? (
        // Days stand on their own; the month is only named for screen readers.
        <h2 className="sr-only">{label}</h2>
      ) : (
        <div className="group/heading glass sticky top-[calc(var(--safe-top)+var(--bar-top,5rem))] z-10 flex w-fit items-center gap-2 rounded-full px-3.5 py-1">
          <h2 className="type-card-title">
            {label}
            <span className="ml-2 type-caption text-muted-foreground">
              {formatCount(loaded?.length ?? bucket.count, 'item')}
            </span>
          </h2>
          {loaded && <SelectAllOf label={label} items={loaded} handlers={handlers} />}
        </div>
      )}
      {month?.status === 'ok' ? (
        <div className={cn('grid', byDay ? 'gap-6' : 'gap-4')}>
          {days.map(([day, items]) => (
            <div
              key={day || 'month'}
              data-day={day || undefined}
              className="grid scroll-mt-[calc(var(--safe-top)+var(--bar-top,5rem)+3rem)] gap-2"
            >
              {day &&
                (byDay ? (
                  <div className="group/heading glass sticky top-[calc(var(--safe-top)+var(--bar-top,5rem))] z-10 flex w-fit items-center gap-2 rounded-full px-3.5 py-1">
                    <h3 className="type-card-title">
                      {dayLabel(day)}
                      <span className="ml-2 type-caption text-muted-foreground">
                        {formatCount(items.length, 'item')}
                      </span>
                    </h3>
                    <SelectAllOf label={dayLabel(day)} items={items} handlers={handlers} />
                  </div>
                ) : (
                  <div className="group/heading flex min-h-6 items-center gap-2">
                    <h3 className="type-caption font-medium text-muted-foreground">
                      {dayLabel(day)}
                    </h3>
                    <SelectAllOf label={dayLabel(day)} items={items} handlers={handlers} />
                  </div>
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
