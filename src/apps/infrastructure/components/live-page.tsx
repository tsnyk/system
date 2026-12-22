'use client'

import { useEffect, useState, type ReactNode } from 'react'

import type { Live } from '../use-live'

import { CircleAlertIcon, RefreshCwIcon, ServerIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { cn } from '@/lib/utils'

import { formatAge } from '../format'
import { chooseInterval, INTERVAL_CHOICES } from '../interval'

function Age({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])
  return <span className="tabular-nums">{formatAge(now - since)}</span>
}

function LiveStatus({ live }: { live: Live<unknown> }) {
  const { data, receivedAt, error, ended, refreshing, refresh } = live
  const fresh = data !== null && !error && !ended
  return (
    <>
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <span
          aria-hidden
          className={cn(
            'size-2 rounded-full',
            fresh ? 'bg-success' : error || ended ? 'bg-warning' : 'bg-muted-foreground/50',
          )}
        />
        {fresh ? (
          'Live'
        ) : data !== null && receivedAt !== null ? (
          <span>
            Outdated, from <Age since={receivedAt} />
          </span>
        ) : ended ? (
          'Signed out'
        ) : error ? (
          'No data'
        ) : (
          'Loading'
        )}
      </span>
      <IntervalSelect interval={live.interval} fastest={live.fastest} />
      <Button variant="outline" onClick={refresh} disabled={refreshing || ended}>
        <RefreshCwIcon className={refreshing ? 'animate-spin' : undefined} /> Refresh
      </Button>
    </>
  )
}

function IntervalSelect({ interval, fastest }: Pick<Live<unknown>, 'interval' | 'fastest'>) {
  const choices = INTERVAL_CHOICES.filter(({ value }) => value >= fastest)
  return (
    <Select
      items={choices}
      value={interval}
      onValueChange={(value) => value !== null && chooseInterval(value)}
    >
      <SelectTrigger aria-label="Update every" title="Update every">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {choices.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Header, connection state, and skeletons until the first answer is there. */
export function LivePage<T>({
  title,
  description,
  live,
  skeleton,
  children,
}: {
  title: string
  description?: ReactNode
  live: Live<T>
  skeleton: ReactNode
  children: (data: T) => ReactNode
}) {
  const { data, error, ended } = live
  const message = ended
    ? 'Your session has ended. Reload the page to sign in again.'
    : error && data !== null
      ? `${error} The last values are shown; new ones are tried again automatically.`
      : null

  return (
    <PageContainer>
      <PageHeader
        title={title}
        description={description}
        actions={<LiveStatus live={live as Live<unknown>} />}
      />
      {/* Always there, so that screen readers notice the text; changing numbers stay outside. */}
      <div role="status" className="empty:hidden">
        {message && (
          <div className="flex animate-pop flex-wrap items-center gap-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
            <CircleAlertIcon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 wrap-anywhere">{message}</span>
            {ended && (
              <Button size="sm" onClick={() => window.location.reload()}>
                Reload
              </Button>
            )}
          </div>
        )}
      </div>
      {data !== null ? (
        <div
          className={cn('flex flex-col gap-6 transition-opacity', (error || ended) && 'opacity-70')}
        >
          {children(data)}
        </div>
      ) : error ? (
        <Empty className="animate-pop border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ServerIcon />
            </EmptyMedia>
            <EmptyTitle>No data from this machine</EmptyTitle>
            <EmptyDescription role="alert">{error}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={live.refresh} disabled={live.refreshing}>
              Try again
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        !ended && (
          <div aria-busy="true" aria-label="Loading" role="group" className="flex flex-col gap-6">
            {skeleton}
          </div>
        )
      )}
    </PageContainer>
  )
}
