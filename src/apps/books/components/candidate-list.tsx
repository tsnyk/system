import type { ReactNode } from 'react'

import { Badge } from '@/components/reui/badge'
import { ArrowUpRightIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'

import { FIELD_LABEL } from '../form'
import { EDITION_LABEL, MATCH } from '../labels'
import type { AggregatedMetadata, Candidate } from '../types'

import { BookCover } from './book-cover'
import { SmoothDetails } from '@/components/smooth-details'

const label = (field: string) => FIELD_LABEL[field] ?? field

function ResultCard({
  cover,
  badges,
  title,
  children,
  conflicts,
  missing,
  action,
  testId,
}: {
  cover?: string
  badges: ReactNode
  title?: string
  children: ReactNode
  conflicts: Candidate['conflicts']
  missing: string[]
  action: ReactNode
  testId: string
}) {
  return (
    <li
      data-testid={testId}
      className="flex animate-item flex-wrap gap-4 rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/8 sm:flex-nowrap dark:ring-foreground/10"
    >
      <BookCover src={cover} />
      <div className="grid min-w-0 flex-1 content-start gap-1 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">{badges}</div>
        <p className="font-medium wrap-anywhere">{title ?? '(no title)'}</p>
        {children}
        {conflicts.map((conflict) => (
          <p key={conflict.field} className="text-xs text-warning-foreground dark:text-warning">
            {label(conflict.field)} differs:{' '}
            {conflict.values
              .map(({ value, providerId }) => `“${value}” (${providerId})`)
              .join(', ')}
          </p>
        ))}
        {missing.length > 0 && (
          <p className="text-xs text-muted-foreground">Missing: {missing.map(label).join(', ')}</p>
        )}
      </div>
      <div className="w-full sm:w-auto">{action}</div>
    </li>
  )
}

/** The combination of every exact match, field by field from the most trusted source. */
export function CombinedResult({
  aggregated,
  onApply,
}: {
  aggregated: AggregatedMetadata
  onApply: () => void
}) {
  const { fields, conflicts, missingFields, sourceProviders } = aggregated
  const value = (field: keyof typeof fields) => fields[field]?.value as string | undefined
  const authors = fields.authors?.value as string[] | undefined
  return (
    <ResultCard
      testId="combined"
      cover={value('coverImageUrl')}
      title={value('title')}
      badges={
        <>
          <Badge variant="success-light">Exact ISBN match</Badge>
          <span className="text-xs text-muted-foreground">
            Combined from {sourceProviders.length} sources
          </span>
        </>
      }
      conflicts={conflicts}
      missing={missingFields}
      action={<Button onClick={onApply}>Use combined</Button>}
    >
      <p className="text-muted-foreground">
        {[authors?.join(', '), value('publisher')].filter(Boolean).join(' · ')}
      </p>
    </ResultCard>
  )
}

export function CandidateResult({
  candidate,
  onApply,
}: {
  candidate: Candidate
  onApply: () => void
}) {
  const { record, matchType, edition, reasons, score, confidence } = candidate
  const facts = [
    record.publisher,
    record.publicationDate,
    record.isbn13 ?? record.isbn10,
    record.language,
  ]
  return (
    <ResultCard
      testId="candidate"
      cover={record.coverImageUrl}
      title={[record.title, record.subtitle].filter(Boolean).join(': ') || undefined}
      badges={
        <>
          <Badge variant={MATCH[matchType].tone}>{MATCH[matchType].label}</Badge>
          <Badge variant="outline">{EDITION_LABEL[edition]}</Badge>
        </>
      }
      conflicts={candidate.conflicts}
      missing={candidate.missingFields}
      action={
        <Button variant="outline" onClick={onApply}>
          Use
        </Button>
      }
    >
      {record.authors && <p>{record.authors.join(', ')}</p>}
      {record.translators && <p>Translated by {record.translators.join(', ')}</p>}
      <p className="text-muted-foreground">{facts.filter(Boolean).join(' · ')}</p>
      <p className="text-xs text-muted-foreground">
        {record.providerUrl ? (
          <a
            href={record.providerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 underline underline-offset-2"
          >
            {record.providerName} <ArrowUpRightIcon className="size-3" />
          </a>
        ) : (
          record.providerName
        )}
      </p>
      <SmoothDetails className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">
          Score {Math.round(score)}, {confidence} confidence
        </summary>
        <ul className="mt-1 list-disc pl-4">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </SmoothDetails>
    </ResultCard>
  )
}
