import Link from 'next/link'

import { cn } from '@/lib/utils'

import { libraryHref } from '../library-href'
import type { SeriesGroup } from '../types'
import { summarizeVolumes, volumeLabel } from '../volumes'
import { BookCover } from './book-cover'

/** The first cover lies in front; the others look out behind it. */
const FAN = ['z-2', 'z-1 translate-x-4 rotate-4 scale-95', 'translate-x-8 rotate-8 scale-90']

export function SeriesCard({ series }: { series: SeriesGroup }) {
  const { owned, missing } = summarizeVolumes(series.volumes)
  const covers = series.covers.length > 0 ? series.covers.slice(0, FAN.length) : [null]

  return (
    <Link
      href={libraryHref({ series: series.name, sort: 'series' })}
      className="flex h-full gap-4 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 dark:shadow-none dark:ring-foreground/10"
    >
      <div className="relative isolate h-27 w-28 shrink-0" aria-hidden>
        {covers.map((cover, i) => (
          <div key={i} className={cn('absolute top-1 left-0 origin-bottom', FAN[i])}>
            <BookCover src={cover} className="w-16 shadow-sm" />
          </div>
        ))}
      </div>
      <div className="grid min-w-0 content-start gap-1 text-sm">
        <h2 className="type-card-title line-clamp-2 wrap-anywhere">{series.name}</h2>
        {series.authors.length > 0 && (
          <p className="line-clamp-1 text-muted-foreground">{series.authors.join(', ')}</p>
        )}
        <p className="text-muted-foreground">
          {series.count} {series.count === 1 ? 'book' : 'books'}
        </p>
        {owned && <p className="line-clamp-2 wrap-anywhere">{volumeLabel(owned)}</p>}
        {missing && (
          <p className="line-clamp-2 text-xs wrap-anywhere text-muted-foreground">
            Missing {missing}
          </p>
        )}
      </div>
    </Link>
  )
}
