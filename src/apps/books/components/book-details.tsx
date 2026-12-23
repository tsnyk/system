'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDay, formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { FieldKey } from '../form'
import { languageName } from '../language'
import type { BookInfo } from '../use-book-info'
import { volumeLabel } from '../volumes'
import { BookCover } from './book-cover'

/** Shorter descriptions are shown in full. */
const LONG_DESCRIPTION = 280

const SHOWN: FieldKey[] = [
  'coverImageUrl',
  'title',
  'subtitle',
  'series',
  'volumeNumber',
  'authors',
  'price',
  'publicationDate',
  'publisher',
  'language',
  'pageCount',
  'format',
  'edition',
  'description',
]

/** All that is known about a checked book; what is unknown is left out. It has no frame of its own. */
export function BookDetails({
  isbn13,
  info: { values, sources, currency, lookup, message },
  onRetry,
  className,
}: {
  isbn13: string
  info: BookInfo
  onRetry: () => void
  className?: string
}) {
  const running = lookup === 'running'
  const known = SHOWN.some((key) => values[key])
  const facts = [
    [
      'ISBN',
      <span key="isbn" className="font-mono">
        {isbn13}
      </span>,
    ],
    // Sources often know only the year or the month.
    [
      'Published',
      /^\d{4}-\d\d-\d\d$/.test(values.publicationDate)
        ? formatDay(values.publicationDate)
        : values.publicationDate,
    ],
    ['Publisher', values.publisher],
    ['Language', values.language && languageName(values.language)],
    ['Pages', values.pageCount],
    ['Format', values.format],
    ['Edition', values.edition],
  ] as const
  const from = new Map(
    SHOWN.flatMap((key) => {
      const source = values[key] && sources[key]
      return source ? [[source.providerId, source] as const] : []
    }),
  )
  const problem = lookup === 'none' || lookup === 'failed'
  const other = known ? 'other ' : ''

  return (
    <section
      aria-label="Book details"
      aria-busy={running}
      className={cn(
        'relative grid min-w-0 gap-4',
        known || running ? 'content-start text-left' : 'place-content-center text-center',
        className,
      )}
    >
      {(known || running) && (
        <>
          <div className="flex gap-3">
            {known ? (
              <BookCover src={values.coverImageUrl} className="w-20" />
            ) : (
              <Skeleton className="aspect-2/3 w-20 shrink-0 rounded-[10px]" />
            )}
            {known ? (
              <div className="grid min-w-0 flex-1 content-start gap-1 wrap-anywhere">
                {values.title && <p className="type-card-title">{values.title}</p>}
                {values.subtitle && <p>{values.subtitle}</p>}
                {(values.series || values.volumeNumber) && (
                  <p className="text-muted-foreground">
                    {[values.series, values.volumeNumber && volumeLabel(values.volumeNumber)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {values.authors && <p className="text-muted-foreground">{values.authors}</p>}
                {values.price && (
                  <p className="text-base font-medium tabular-nums">
                    {formatMoney(values.price, currency)}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid flex-1 content-start gap-2 pt-1">
                <Skeleton className="h-5" />
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            )}
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
            {facts.map(
              ([label, value]) =>
                value && (
                  <div key={label} className="col-span-full grid grid-cols-subgrid">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="wrap-anywhere">{value}</dd>
                  </div>
                ),
            )}
          </dl>
          {running && (
            <div aria-hidden className="grid gap-2">
              <Skeleton className="h-4" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          )}
          {values.description && <Description text={values.description} />}
        </>
      )}

      {/* Only this is read aloud when the lookup ends, not the details. */}
      <div className={problem ? 'grid gap-3' : 'sr-only'}>
        <p role="status" className="text-balance wrap-anywhere text-muted-foreground">
          {lookup === 'running' && 'Looking up the details…'}
          {lookup === 'done' && 'Details found.'}
          {lookup === 'none' && `No ${other}details found for ${isbn13}.`}
          {lookup === 'failed' && `No ${other}details yet for ${isbn13}. ${message}`}
        </p>
        {lookup === 'failed' && (
          <Button
            variant="outline"
            className={known ? 'justify-self-start' : 'justify-self-center'}
            onClick={onRetry}
          >
            Try again
          </Button>
        )}
      </div>

      {from.size > 0 && (
        <p className="type-caption wrap-anywhere text-muted-foreground">
          Details from{' '}
          {[...from.values()].map(({ providerId, providerName, url }, i) => (
            <span key={providerId}>
              {i > 0 && ', '}
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  {providerName}
                </a>
              ) : (
                providerName
              )}
            </span>
          ))}
        </p>
      )}
    </section>
  )
}

function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  const long = text.length > LONG_DESCRIPTION
  return (
    <div className="grid justify-items-start gap-1">
      <p
        className={cn(
          'max-w-prose whitespace-pre-line wrap-anywhere',
          long && !open && 'line-clamp-4',
        )}
      >
        {text}
      </p>
      {long && (
        <Button
          variant="link"
          className="h-auto p-0"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Show less' : 'Read more'}
        </Button>
      )}
    </div>
  )
}
