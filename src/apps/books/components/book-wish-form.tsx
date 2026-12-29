'use client'

import { useId, useRef, useState, type ReactNode } from 'react'

import { ChevronRightIcon, ScanBarcodeIcon, SearchIcon } from '@/components/icons'
import { SmoothDetails } from '@/components/smooth-details'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { saveBookWishAction } from '../actions'
import { bestOffer, editField, FIELD_LABEL } from '../form'
import { validateIsbn } from '../isbn'
import type { BookWish, MetadataSearchRequest } from '../types'
import { useLookup, type LookupState } from '../../../hooks/use-lookup'
import {
  buildWishInput,
  fillWish,
  foundLink,
  formFromWish,
  WISH_CURRENCIES,
  wishExtras,
  type WishExtras,
} from '../wish-form'
import { BookCover } from './book-cover'
import type { IsbnLookup } from './book-lookup'
import { ScanDialog } from './scan-dialog'

type TextField = 'title' | 'series' | 'volumeNumber' | 'authors' | 'price'

/** `at` tells apart two errors with the same message, so that each one shakes. */
type SaveError = { at: number; message: string; existing?: { id: number } }

/** Adds a book to the wishlist, or edits one on it. It saves by itself and then calls `onDone`. */
export function BookWishForm({
  wish,
  isbn,
  found,
  onDone,
}: {
  wish?: BookWish
  /** the number a new wish starts with */
  isbn?: string
  /** a lookup of `isbn` that the page has made or is making: it fills in the form like one made here */
  found?: LookupState<IsbnLookup>
  onDone: () => void
}) {
  // The page below may have a form with the same fields.
  const id = useId()
  const [form, setForm] = useState(() => formFromWish(wish))
  const [extras, setExtras] = useState(() => wishExtras(wish, isbn))
  const [error, setError] = useState<SaveError | null>(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const lookupButton = useRef<HTMLButtonElement>(null)

  const setExtra = (key: keyof WishExtras, value: string) =>
    setExtras((current) => ({ ...current, [key]: value }))

  const { normalizedIsbn } = validateIsbn(extras.isbn)
  const lookup = useLookup<Omit<MetadataSearchRequest, 'requestId'>, IsbnLookup>(
    '/-/books/metadata/isbn',
  )
  const [searched, setSearched] = useState<string | null>(null)
  // An answer belongs to the ISBN it was asked for; it is of no use once that is changed.
  const given = normalizedIsbn && normalizedIsbn === isbn ? found : null
  const answer = searched === normalizedIsbn ? lookup.state : given
  const running = lookup.running || answer?.phase === 'running'
  const offer = answer?.phase === 'done' ? bestOffer(answer.data.result) : null

  const lookUp = () => {
    if (!normalizedIsbn) return
    // Searching again should really ask again where nothing was found before.
    const again = answer?.phase === 'done' || answer?.phase === 'error'
    setSearched(normalizedIsbn)
    void lookup.search({
      isbn: normalizedIsbn,
      options: again ? { bypassNegativeCache: true } : undefined,
    })
  }
  // Each answer fills in the form once, as soon as it is there.
  const [applied, setApplied] = useState<typeof answer>(null)
  // The link a lookup filled in, which the next one may replace. null: none has yet.
  const [filledUrl, setFilledUrl] = useState<string | null>(null)
  if (answer?.phase === 'done' && answer !== applied) {
    setApplied(answer)
    if (offer) {
      setForm(fillWish(form, offer, extras.currency))
      const url = foundLink(answer.data.result)
      const own = extras.url.trim() && extras.url !== filledUrl
      if (!own && (url || filledUrl)) {
        setExtra('url', url)
        setFilledUrl(url)
      }
    }
  }

  const save = async (at: number) => {
    if (savingRef.current) return
    const built = buildWishInput(form, extras)
    if (!built.ok) {
      setError({ at, message: built.error })
      document.getElementById(`${id}-${built.field}`)?.focus()
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    const result = await saveBookWishAction(wish?.id ?? null, built.input).catch(() => null)
    savingRef.current = false
    setSaving(false)
    if (result?.ok) return onDone()
    setError({
      at,
      message:
        result?.error ?? 'Could not reach the server. Your entries are still here; try again.',
      existing: result?.existing,
    })
  }

  const text = (key: TextField, props: { hint?: string; inputMode?: 'decimal' } = {}) => {
    const { hint, ...input } = props
    return (
      <Field>
        <FieldLabel htmlFor={`${id}-${key}`}>
          {FIELD_LABEL[key]}
          {key === 'title' && <span className="text-destructive">*</span>}
          {hint && <span className="font-normal text-muted-foreground">{hint}</span>}
        </FieldLabel>
        <Input
          id={`${id}-${key}`}
          autoComplete="off"
          value={form.values[key]}
          onChange={(event) => setForm(editField(form, key, event.target.value))}
          {...input}
        />
      </Field>
    )
  }

  let message: ReactNode = null
  if (answer?.phase === 'error') message = answer.message
  else if (offer) message = 'Details filled in. Check them, then save.'
  else if (answer?.phase === 'done') message = 'No source knows this ISBN. Type the title yourself.'

  return (
    <form
      noValidate
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        // In a dialog this form is still inside the page's own one, as far as React is concerned.
        event.stopPropagation()
        void save(event.timeStamp)
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-isbn`}>ISBN</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <ScanBarcodeIcon />
          </InputGroupAddon>
          <InputGroupInput
            id={`${id}-isbn`}
            autoComplete="off"
            spellCheck={false}
            placeholder="978…"
            className="font-mono"
            value={extras.isbn}
            onChange={(event) => setExtra('isbn', event.target.value)}
            onKeyDown={(event) => {
              // Hardware scanners end with Enter. That must neither save nor search.
              if (event.key !== 'Enter') return
              event.preventDefault()
              lookupButton.current?.focus()
            }}
          />
        </InputGroup>
        <div className="flex gap-2">
          <ScanDialog onScan={(isbn13) => setExtra('isbn', isbn13)} className="flex-1" />
          <Button
            ref={lookupButton}
            variant="outline"
            className="flex-1"
            disabled={!normalizedIsbn || running}
            onClick={lookUp}
          >
            {running ? <Spinner /> : <SearchIcon />}
            {running ? 'Searching…' : 'Look up'}
          </Button>
        </div>
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {message}
        </p>
      </Field>

      {form.values.coverImageUrl && (
        <div className="flex items-center gap-3">
          <BookCover src={form.values.coverImageUrl} />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setForm(editField(form, 'coverImageUrl', ''))}
          >
            Remove cover
          </Button>
        </div>
      )}
      {text('title')}
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        {text('series')}
        {text('volumeNumber')}
      </div>
      {text('authors', { hint: 'separate with ;' })}
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        {text('price', { inputMode: 'decimal' })}
        <Field>
          <FieldLabel htmlFor={`${id}-currency`}>{FIELD_LABEL.currency}</FieldLabel>
          <Select
            value={extras.currency}
            onValueChange={(value) => value && setExtra('currency', value)}
          >
            <SelectTrigger id={`${id}-currency`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...new Set([...WISH_CURRENCIES, extras.currency])].map((currency) => (
                <SelectItem key={currency} value={currency}>
                  {currency}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      {/* The extra room keeps focus rings from being cut off. */}
      <SmoothDetails
        open={Boolean(wish?.url || wish?.notes) || filledUrl !== null}
        className="group/more -mx-1"
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-[10px] px-1 text-sm font-medium outline-none [&::-webkit-details-marker]:hidden focus-visible:ring-3 focus-visible:ring-ring/50">
          <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-open/more:rotate-90" />
          Link and notes
        </summary>
        <div className="grid gap-4 px-1 pt-2 pb-1">
          <Field>
            <FieldLabel htmlFor={`${id}-url`}>
              {FIELD_LABEL.url}
              <span className="font-normal text-muted-foreground">where to buy it</span>
            </FieldLabel>
            <Input
              id={`${id}-url`}
              type="url"
              autoComplete="off"
              placeholder="https://"
              value={extras.url}
              onChange={(event) => setExtra('url', event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-notes`}>{FIELD_LABEL.notes}</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              rows={3}
              value={extras.notes}
              onChange={(event) => setExtra('notes', event.target.value)}
            />
          </Field>
        </div>
      </SmoothDetails>

      {error && (
        <p
          key={error.at}
          role="alert"
          className="animate-shake text-sm text-destructive wrap-anywhere"
        >
          {error.message}{' '}
          {error.existing && (
            <a
              href={`/-/books/${error.existing.id}`}
              // Next to it, so that what is typed here is not lost.
              target="_blank"
              rel="noopener"
              className="underline underline-offset-2"
            >
              Open it
            </a>
          )}
        </p>
      )}
      <Button type="submit" className="w-full sm:w-auto sm:justify-self-end" disabled={saving}>
        {saving && <Spinner />}
        {wish ? 'Save changes' : 'Add to wishlist'}
      </Button>
    </form>
  )
}
