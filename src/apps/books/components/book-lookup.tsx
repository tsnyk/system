'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'

import { ScanBarcodeIcon, SearchIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'

import { isExact, offerFromAggregated, offerFromCandidate, type MetadataOffer } from '../form'
import { validateIsbn } from '../isbn'
import { statusText } from '../labels'
import type {
  LinkSearchRequest,
  MetadataSearchRequest,
  MetadataSearchResponse,
  ProviderInfo,
  TitleSearchRequest,
  TitleSearchResponse,
} from '../types'
import { useLookup } from '../use-lookup'

import { CandidateResult, CombinedResult } from './candidate-list'
import { SourceStatus } from './source-status'

type IsbnLookup = { result: MetadataSearchResponse; existing: { id: number; title: string } | null }

export function BookLookup({
  isbn,
  onIsbnChange,
  onApply,
  providers,
  bookId,
}: {
  isbn: string
  onIsbnChange: (isbn: string) => void
  onApply: (offer: MetadataOffer) => void
  providers: ProviderInfo[]
  /** the book being edited: finding it in the library is no surprise */
  bookId?: number
}) {
  const validation = validateIsbn(isbn)
  const searchButton = useRef<HTMLButtonElement>(null)
  const lookup = useLookup<Omit<MetadataSearchRequest, 'requestId'>, IsbnLookup>(
    '/books/metadata/isbn',
  )
  const [searched, setSearched] = useState<string | null>(null)
  const [titleOpen, setTitleOpen] = useState(false)

  // Results belong to the ISBN they were searched with; hide them once it is changed.
  const current = searched !== null && searched === validation.normalizedIsbn
  const found = current && lookup.state.phase === 'done' ? lookup.state.data : null
  const failed = current && lookup.state.phase === 'error' ? lookup.state.message : null
  const candidates = found?.result.candidates ?? []
  const nothingFound = found !== null && candidates.length === 0
  const exact = candidates.filter((candidate) => isExact(candidate.matchType))
  const aggregated = found?.result.aggregated
  // Naiin limits or refuses automated searches; the user can still open it and paste the link.
  const naiin = found?.result.providers.find((provider) => provider.providerId === 'naiin')
  const askForLink = found !== null && (exact.length === 0 || naiin?.errorCategory !== undefined)
  const existing = found?.existing && found.existing.id !== bookId ? found.existing : null

  const search = () => {
    const normalized = validation.normalizedIsbn
    if (!normalized || lookup.running) return
    setSearched(normalized)
    void lookup.search({
      isbn: normalized,
      // Searching again should really ask again where nothing was found before.
      options: found || failed ? { bypassNegativeCache: true } : undefined,
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Look up details</CardTitle>
        <CardDescription>
          Type or scan the ISBN, then press Search. Or skip this and fill in the details yourself.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <Field data-invalid={isbn.trim() !== '' && !validation.valid}>
          <FieldLabel htmlFor="isbn">ISBN</FieldLabel>
          <div className="flex gap-2">
            <InputGroup>
              <InputGroupAddon>
                <ScanBarcodeIcon />
              </InputGroupAddon>
              <InputGroupInput
                id="isbn"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                autoFocus={!bookId}
                placeholder="978…"
                className="font-mono"
                aria-describedby="isbn-message"
                aria-invalid={isbn.trim() !== '' && !validation.valid}
                value={isbn}
                onChange={(event) => onIsbnChange(event.target.value)}
                onKeyDown={(event) => {
                  // Barcode scanners end with Enter. That must not start a search, so only move on.
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  if (validation.valid) searchButton.current?.focus()
                }}
              />
            </InputGroup>
            <Button
              ref={searchButton}
              onClick={search}
              disabled={!validation.valid || lookup.running}
            >
              {lookup.running ? <Spinner /> : <SearchIcon className="animate-pop" />}
              {lookup.running ? 'Searching…' : found || failed ? 'Search again' : 'Search'}
            </Button>
          </div>
          <div id="isbn-message" aria-live="polite">
            {isbn.trim() !== '' && !validation.valid && (
              <FieldError className="animate-pop">{validation.validationMessage}</FieldError>
            )}
            {validation.valid && (
              <FieldDescription className="animate-pop">
                Valid {validation.format}
                {validation.format === 'ISBN-10' && (
                  <>
                    {' '}
                    (ISBN-13 <span className="font-mono">{validation.isbn13}</span>)
                  </>
                )}
              </FieldDescription>
            )}
          </div>
        </Field>

        {(lookup.running || found) && (
          <SourceStatus
            providers={providers}
            results={found?.result.providers ?? null}
            running={lookup.running}
          />
        )}
        {failed && (
          <p role="alert" className="animate-shake text-sm text-destructive">
            {failed}
          </p>
        )}
        {existing && (
          <p role="status" className="animate-pop rounded-lg border bg-muted/50 p-3 text-sm">
            Already in your library:{' '}
            <Link
              href={`/books/${existing.id}`}
              className="font-medium underline underline-offset-2"
            >
              {existing.title}
            </Link>
          </p>
        )}
        {candidates.length > 0 && (
          <ul aria-label="Results" className="stagger grid gap-3">
            {aggregated && aggregated.sourceProviders.length > 1 && (
              <CombinedResult
                aggregated={aggregated}
                onApply={() =>
                  onApply(offerFromAggregated(aggregated, exact, found!.result.normalizedIsbn))
                }
              />
            )}
            {candidates.map((candidate) => (
              <CandidateResult
                key={candidate.candidateId}
                candidate={candidate}
                onApply={() => onApply(offerFromCandidate(candidate, found!.result.normalizedIsbn))}
              />
            ))}
          </ul>
        )}
        {nothingFound && (
          <p data-testid="no-results" className="animate-pop text-sm text-muted-foreground">
            No source knows this ISBN. It stays filled in: paste a link, try the title, or add the
            details yourself.
          </p>
        )}

        {askForLink && (
          <LinkSearch
            key={found.result.normalizedIsbn}
            isbn={found.result.normalizedIsbn}
            blocked={naiin?.errorCategory !== undefined}
            onApply={onApply}
          />
        )}

        {nothingFound || titleOpen ? (
          <TitleSearch isbn={validation.normalizedIsbn} onApply={onApply} />
        ) : (
          <Button
            variant="link"
            className="h-auto justify-self-start p-0"
            onClick={() => setTitleOpen(true)}
          >
            No ISBN? Search by title
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

/** For when the search found nothing or was refused: the user finds the book's page themselves. */
function LinkSearch({
  isbn,
  blocked,
  onApply,
}: {
  isbn: string
  blocked: boolean
  onApply: (offer: MetadataOffer) => void
}) {
  const lookup = useLookup<Omit<LinkSearchRequest, 'requestId'>, TitleSearchResponse>(
    '/books/metadata/link',
  )
  const [url, setUrl] = useState('')
  const found = lookup.state.phase === 'done' ? lookup.state.data : null
  const failure = found?.providers.find((provider) => provider.errorCategory)

  return (
    <section aria-label="Use a link" className="grid animate-item gap-3 border-t pt-5">
      <Field>
        <FieldLabel htmlFor="book-link">Link to the book</FieldLabel>
        <FieldDescription>
          {blocked ? 'Naiin did not answer the search. ' : ''}
          <a
            href={`https://www.naiin.com/search-result?title=${isbn}`}
            target="_blank"
            rel="noreferrer"
          >
            Find it on Naiin
          </a>{' '}
          or SE-ED, then paste the address of the book’s page here.
        </FieldDescription>
        <div className="flex gap-2">
          <Input
            id="book-link"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://www.naiin.com/product/detail/…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <Button
            variant="outline"
            onClick={() => void lookup.search({ url: url.trim(), isbn })}
            disabled={!url.trim() || lookup.running}
          >
            {lookup.running ? <Spinner /> : <SearchIcon className="animate-pop" />}
            {lookup.running ? 'Reading…' : 'Get details'}
          </Button>
        </div>
      </Field>
      {lookup.state.phase === 'error' && (
        <p role="alert" className="animate-shake text-sm text-destructive">
          {lookup.state.message}
        </p>
      )}
      {found && found.candidates.length === 0 && (
        <p role="status" className="animate-pop text-sm text-muted-foreground">
          {failure
            ? `${failure.providerName} could not be read: ${statusText(failure).toLowerCase()}. Add the details yourself, or try again later.`
            : 'There is no book on that page.'}
        </p>
      )}
      {found && found.candidates.length > 0 && (
        <ul aria-label="Link result" className="stagger grid gap-3">
          {found.candidates.map((candidate) => (
            <CandidateResult
              key={candidate.candidateId}
              candidate={candidate}
              onApply={() => onApply(offerFromCandidate(candidate, isbn))}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

const TITLE_FIELDS = [
  { key: 'title', label: 'Title' },
  { key: 'volume', label: 'Volume' },
  { key: 'author', label: 'Author' },
  { key: 'publisher', label: 'Publisher' },
] as const

function TitleSearch({
  isbn,
  onApply,
}: {
  isbn: string | null
  onApply: (offer: MetadataOffer) => void
}) {
  const lookup = useLookup<Omit<TitleSearchRequest, 'requestId'>, TitleSearchResponse>(
    '/books/metadata/title',
  )
  const [query, setQuery] = useState({ title: '', author: '', publisher: '', volume: '' })
  const found = lookup.state.phase === 'done' ? lookup.state.data : null

  const search = () => {
    const filled = Object.fromEntries(
      Object.entries(query)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => value),
    )
    void lookup.search({ ...filled, title: query.title.trim(), ...(isbn ? { isbn } : {}) })
  }

  return (
    <section aria-label="Search by title" className="grid animate-item gap-3 border-t pt-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {TITLE_FIELDS.map(({ key, label }) => (
          <Field key={key}>
            <FieldLabel htmlFor={`search-${key}`}>
              {label}
              {key !== 'title' && (
                <span className="font-normal text-muted-foreground">optional</span>
              )}
            </FieldLabel>
            <Input
              id={`search-${key}`}
              value={query[key]}
              onChange={(event) => setQuery({ ...query, [key]: event.target.value })}
            />
          </Field>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={search} disabled={!query.title.trim() || lookup.running}>
          {lookup.running ? <Spinner /> : <SearchIcon className="animate-pop" />}
          {lookup.running ? 'Searching…' : 'Search by title'}
        </Button>
        <p className="text-sm text-muted-foreground">
          Results are approximate: check the volume and edition.
        </p>
      </div>
      {lookup.state.phase === 'error' && (
        <p role="alert" className="animate-shake text-sm text-destructive">
          {lookup.state.message}
        </p>
      )}
      {found && found.candidates.length === 0 && (
        <p className="animate-pop text-sm text-muted-foreground">
          {found.providers.some((provider) => provider.errorCategory)
            ? 'A source could not be reached, so nothing was found. Try again later.'
            : 'Nothing matches that title.'}
        </p>
      )}
      {found && found.candidates.length > 0 && (
        <ul aria-label="Title results" className="stagger grid gap-3">
          {found.candidates.map((candidate) => (
            <CandidateResult
              key={candidate.candidateId}
              candidate={candidate}
              onApply={() => onApply(offerFromCandidate(candidate))}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
