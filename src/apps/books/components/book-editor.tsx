'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'

import { CheckIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { SmoothDetails } from '@/components/smooth-details'
import { ListInput, SuggestInput } from '@/components/suggest-input'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { formLayoutClassName } from '@/components/shell/page'
import { cn } from '@/lib/utils'

import { createBookAction, updateBookAction } from '../actions'
import {
  applyGuesses,
  applyOffer,
  buildBookInput,
  editField,
  emptyForm,
  FIELD_LABEL,
  formFromBook,
  MAIN_FIELDS,
  MORE_FIELDS,
  overwriteConflicts,
  withoutSeries,
  type BookOptions,
  type FieldKey,
  type FormState,
  type MetadataOffer,
} from '../form'
import type { Book, BookWish, ProviderInfo } from '../types'
import { bookFormFromWish } from '../wish-form'

import { BookCover } from './book-cover'
import { BookLookup } from './book-lookup'

/** `at` tells apart two errors with the same message, so that each one shakes. */
type SaveError = { at: number; message: string; existing?: { id: number; title: string } }

const INPUT_MODE: Partial<Record<FieldKey, 'numeric' | 'decimal'>> = {
  pageCount: 'numeric',
  price: 'decimal',
}

const HIGHLIGHT = 'bg-info/15 dark:bg-info/25'

function newForm(series: string): FormState {
  const form = emptyForm()
  return { ...form, values: { ...form.values, series } }
}

/** Adds a book, or edits `book`. */
export function BookEditor({
  book,
  series = '',
  isbn: givenIsbn = '',
  wish,
  providers,
  options,
}: {
  book?: Book
  /** the series a new book is added to */
  series?: string
  /** the number a new book starts with */
  isbn?: string
  /** the wish a new book fulfils: fills in the form, and leaves the wishlist once it is saved */
  wish?: BookWish
  providers: ProviderInfo[]
  options: BookOptions
}) {
  const router = useRouter()
  const [isbn, setIsbn] = useState(book?.isbn13 ?? wish?.isbn13 ?? givenIsbn)
  const [form, setForm] = useState<FormState>(() => {
    if (book) return formFromBook(book)
    return wish ? bookFormFromWish(wish) : newForm(series)
  })
  /** counts the books added with "Add again": each starts with a fresh lookup */
  const [round, setRound] = useState(0)
  const [offer, setOffer] = useState<MetadataOffer | null>(null)
  const [pending, setPending] = useState<{ offer: MetadataOffer; conflicts: FieldKey[] } | null>(
    null,
  )
  const [error, setError] = useState<SaveError | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const savingRef = useRef(false)
  const details = useRef<HTMLFormElement>(null)
  const [highlighted, setHighlighted] = useState<FieldKey[]>([])

  useEffect(() => {
    if (highlighted.length === 0) return
    const timer = setTimeout(() => setHighlighted([]), 900)
    return () => clearTimeout(timer)
  }, [highlighted])

  const apply = (next: MetadataOffer, keep?: ReadonlySet<FieldKey>) => {
    const applied = applyGuesses(applyOffer(form, next, keep), next, options)
    setForm(applied)
    setHighlighted([...applied.filled].filter((key) => applied.values[key] !== form.values[key]))
    setOffer(next)
    setPending(null)
    if (!isbn.trim() && next.isbn13) setIsbn(next.isbn13)
    toast.success('Details filled in. Check them, then save.')
  }
  const requestApply = (found: MetadataOffer, { show = false } = {}) => {
    const next = series && form.values.series === series ? withoutSeries(found) : found
    if (show) details.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    const conflicts = overwriteConflicts(form, next)
    if (conflicts.length > 0) setPending({ offer: next, conflicts })
    else apply(next)
  }

  const save = async (at: number, again = false) => {
    if (savingRef.current) return
    const built = buildBookInput({ form, isbn, offer, book })
    if (!built.ok) {
      setError({ at, message: built.error })
      document.getElementById(built.field)?.focus()
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      const result = book
        ? await updateBookAction(book.id, built.input)
        : await createBookAction(built.input, round === 0 ? wish?.id : undefined)
      if (result.ok && again) {
        toast.success(`“${built.input.title}” added.`)
        setIsbn('')
        setForm(newForm(series))
        setOffer(null)
        setHighlighted([])
        setRound((count) => count + 1)
        window.scrollTo({ top: 0 })
        savingRef.current = false
        setSaving(false)
        return
      }
      if (result.ok) {
        setSaved(true)
        toast.success(book ? 'Changes saved.' : 'Book added.')
        router.push(`/-/books/${result.data.id}`)
        return
      }
      setError({ at, message: result.error, existing: result.existing })
    } catch {
      setError({
        at,
        message: 'Could not reach the server. Your entries are still here; try again.',
      })
    }
    savingRef.current = false
    setSaving(false)
  }

  const set = (key: FieldKey, value: string) => setForm(editField(form, key, value))

  const field = (def: (typeof MAIN_FIELDS)[number] | (typeof MORE_FIELDS)[number]) => {
    const { key, label } = def
    const source = form.sources[key]
    const highlight = highlighted.includes(key)
    const props = {
      id: key,
      value: form.values[key],
      className: cn('duration-300', highlight && HIGHLIGHT),
      onChange: (event: { target: { value: string } }) => set(key, event.target.value),
    }
    let control: ReactNode
    if (key === 'series') {
      control = (
        <div
          className={cn(
            '[&_input]:duration-300',
            highlight && '[&_input]:bg-info/15 dark:[&_input]:bg-info/25',
          )}
        >
          <SuggestInput
            id={key}
            value={form.values.series}
            onChange={(value) => set('series', value)}
            suggestions={options.series}
          />
        </div>
      )
    } else if ('multiline' in def) control = <Textarea rows={5} {...props} />
    else
      control = (
        <Input type={'type' in def ? def.type : undefined} inputMode={INPUT_MODE[key]} {...props} />
      )

    return (
      <Field key={key}>
        <FieldLabel htmlFor={key}>
          {label}
          {'required' in def && <span className="text-destructive">*</span>}
          {'hint' in def && <span className="font-normal text-muted-foreground">{def.hint}</span>}
          {source && (
            <Badge variant="info-light" className="animate-pop" data-testid={`source-${key}`}>
              {source.providerName}
            </Badge>
          )}
        </FieldLabel>
        {control}
      </Field>
    )
  }
  const [titleField, ...otherFields] = MAIN_FIELDS
  let cancelHref = wish ? '/-/books/wishlist' : '/-/books'
  if (book) cancelHref = `/-/books/${book.id}`

  return (
    <div className={formLayoutClassName}>
      <BookLookup
        key={round}
        isbn={isbn}
        onIsbnChange={setIsbn}
        onApply={requestApply}
        providers={providers}
        bookId={book?.id}
      />

      <form
        ref={details}
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          void save(event.timeStamp)
        }}
        noValidate
        className="scroll-mt-20"
      >
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6">
            <BookCover
              src={form.values.coverImageUrl.replace(/^http:/i, 'https:')}
              className="w-28"
            />
            <div className="grid min-w-0 gap-6">
              <div className="grid gap-4">
                {field(titleField)}
                <CategoryField
                  value={form.values.category}
                  onChange={(value) => set('category', value)}
                  categories={options.categories}
                  className={cn('duration-300', highlighted.includes('category') && HIGHLIGHT)}
                />
                <Field>
                  <FieldLabel htmlFor="tags">
                    Tags
                    <span className="font-normal text-muted-foreground">separate with a comma</span>
                  </FieldLabel>
                  <ListInput
                    id="tags"
                    value={form.tags}
                    onChange={(tags) => setForm({ ...form, tags })}
                    suggestions={options.tags}
                  />
                </Field>
                {otherFields.map(field)}
              </div>
              {/* The extra room keeps focus rings from being cut off. */}
              <SmoothDetails open={Boolean(book)} className="-mx-1">
                <summary className="cursor-pointer rounded-[10px] px-1 py-2 text-sm font-medium">
                  More details
                </summary>
                <div className="grid gap-4 px-1 pt-4 pb-1">{MORE_FIELDS.map(field)}</div>
              </SmoothDetails>
            </div>
          </CardContent>
          <CardFooter className="flex-col-reverse items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            {error && (
              <p
                key={error.at}
                role="alert"
                className="animate-shake text-sm text-destructive wrap-anywhere max-sm:order-last sm:mr-auto"
              >
                {error.message}{' '}
                {error.existing && (
                  <Link
                    href={`/-/books/${error.existing.id}`}
                    className="underline underline-offset-2"
                  >
                    Open it
                  </Link>
                )}
              </p>
            )}
            <Button variant="ghost" nativeButton={false} render={<Link href={cancelHref} />}>
              Cancel
            </Button>
            {!book && (
              <Button
                variant="outline"
                title="Add this book, then start with the next one"
                disabled={saving || !form.values.title.trim()}
                onClick={(event) => void save(event.timeStamp, true)}
              >
                Add again
              </Button>
            )}
            <Button type="submit" disabled={saving || !form.values.title.trim()}>
              {saved ? <CheckIcon className="animate-pop" /> : saving && <Spinner />}
              {book ? 'Save changes' : 'Add to library'}
            </Button>
          </CardFooter>
        </Card>
      </form>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        {pending && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Replace what is already filled in?</AlertDialogTitle>
              <AlertDialogDescription>
                These fields have a different value. Empty fields are filled in either way.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ul className="grid max-h-64 gap-2 overflow-y-auto text-sm">
              {pending.conflicts.map((key) => (
                <li key={key} className="animate-item wrap-anywhere">
                  <span className="font-medium">{FIELD_LABEL[key]}</span>
                  <span className="line-clamp-2 text-muted-foreground line-through">
                    {form.values[key]}
                  </span>
                  <span className="line-clamp-2">{pending.offer.values[key]}</span>
                </li>
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <Button
                variant="outline"
                onClick={() => apply(pending.offer, new Set(pending.conflicts))}
              >
                Keep mine
              </Button>
              <Button onClick={() => apply(pending.offer)}>Replace all</Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </div>
  )
}

function CategoryField({
  value,
  onChange,
  categories,
  className,
}: {
  value: string
  onChange: (value: string) => void
  categories: string[]
  className?: string
}) {
  const router = useRouter()
  // The saved category may have been deleted or renamed since the page was opened.
  const names = value && !categories.includes(value) ? [value, ...categories] : categories
  const choices = [
    { value: '', label: 'No category' },
    ...names.map((name) => ({ value: name, label: name })),
  ]
  return (
    <Field>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor="category">Category</FieldLabel>
        {/* In a new tab, so that what is typed here is not lost. */}
        <Link
          href="/-/books/categories"
          target="_blank"
          onClick={() => window.addEventListener('focus', () => router.refresh(), { once: true })}
          className="relative touch-target rounded-sm text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Manage categories
        </Link>
      </div>
      <Select items={choices} value={value} onValueChange={(next) => onChange(next ?? '')}>
        <SelectTrigger id="category" className={cn('w-full', className)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {choice.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}
