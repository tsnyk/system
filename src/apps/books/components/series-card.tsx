import Link from 'next/link'

import { cn } from '@/lib/utils'

import { libraryHref } from '../library-href'
import type { SeriesGroup } from '../types'
import { summarizeVolumes, volumeLabel } from '../volumes'
import { BookCover } from './book-cover'

/** The first cover lies in front; the others look out behind it and spread on hover. */
const FAN = [
  'z-2',
  'z-1 translate-x-4 rotate-4 scale-95 group-hover/series:translate-x-5 group-hover/series:rotate-6',
  'translate-x-8 rotate-8 scale-90 group-hover/series:translate-x-10 group-hover/series:rotate-12',
]

export function SeriesCard({ series }: { series: SeriesGroup }) {
  const { owned, missing } = summarizeVolumes(series.volumes)
  const covers = series.covers.length > 0 ? series.covers.slice(0, FAN.length) : [null]

  return (
    <Link
      href={libraryHref({ series: series.name, sort: 'series' })}
      className="group/series lift flex h-full gap-4 rounded-xl border bg-card p-4 outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="relative isolate h-27 w-28 shrink-0" aria-hidden>
        {covers.map((cover, i) => (
          <div
            key={i}
            className={cn(
              'absolute top-1 left-0 origin-bottom transition-[translate,rotate] duration-200',
              FAN[i],
            )}
          >
            <BookCover src={cover} className="w-16 shadow-sm" />
          </div>
        ))}
      </div>
      <div className="grid min-w-0 content-start gap-1 text-sm">
        <h2 className="line-clamp-2 font-medium wrap-anywhere">{series.name}</h2>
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
