'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/reui/badge'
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
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

import { createBookAction, updateBookAction } from '../actions'
import {
  applyOffer,
  buildBookInput,
  editField,
  emptyForm,
  FIELD_LABEL,
  formFromBook,
  MAIN_FIELDS,
  MORE_FIELDS,
  overwriteConflicts,
  type FieldKey,
  type FormState,
  type MetadataOffer,
} from '../form'
import type { Book, ProviderInfo } from '../types'

import { BookCover } from './book-cover'
import { BookLookup } from './book-lookup'

type SaveError = { message: string; existing?: { id: number; title: string } }

/** Adds a book, or edits `book`. */
export function BookEditor({ book, providers }: { book?: Book; providers: ProviderInfo[] }) {
  const router = useRouter()
  const [isbn, setIsbn] = useState(book?.isbn13 ?? '')
  const [form, setForm] = useState<FormState>(() => (book ? formFromBook(book) : emptyForm()))
  const [offer, setOffer] = useState<MetadataOffer | null>(null)
  const [pending, setPending] = useState<{ offer: MetadataOffer; conflicts: FieldKey[] } | null>(
    null,
  )
  const [error, setError] = useState<SaveError | null>(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const apply = (next: MetadataOffer, keep?: ReadonlySet<FieldKey>) => {
    setForm(applyOffer(form, next, keep))
    setOffer(next)
    setPending(null)
    if (!isbn.trim() && next.isbn13) setIsbn(next.isbn13)
    toast.success('Details filled in. Check them, then save.')
  }
  const requestApply = (next: MetadataOffer) => {
    const conflicts = overwriteConflicts(form, next)
    if (conflicts.length > 0) setPending({ offer: next, conflicts })
    else apply(next)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (savingRef.current) return
    const built = buildBookInput({ form, isbn, offer, book })
    if (!built.ok) {
      setError({ message: built.error })
      document.getElementById(built.field)?.focus()
      return
    }
    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      const result = book
        ? await updateBookAction(book.id, built.input)
        : await createBookAction(built.input)
      if (result.ok) {
        toast.success(book ? 'Changes saved.' : 'Book added.')
        router.push(`/books/${result.data.id}`)
        return
      }
      setError({ message: result.error, existing: result.existing })
    } catch {
      setError({ message: 'Could not reach the server. Your entries are still here; try again.' })
    }
    savingRef.current = false
    setSaving(false)
  }

  const field = (def: (typeof MAIN_FIELDS)[number] | (typeof MORE_FIELDS)[number]) => {
    const { key, label } = def
    const source = form.sources[key]
    const props = {
      id: key,
      value: form.values[key],
      onChange: (event: { target: { value: string } }) =>
        setForm(editField(form, key, event.target.value)),
    }
    return (
      <Field key={key} className={cn('wide' in def && 'sm:col-span-2')}>
        <FieldLabel htmlFor={key}>
          {label}
          {'required' in def && <span className="text-destructive">*</span>}
          {'hint' in def && <span className="font-normal text-muted-foreground">{def.hint}</span>}
          {source && (
            <Badge variant="info-light" data-testid={`source-${key}`}>
              {source.providerName}
            </Badge>
          )}
        </FieldLabel>
        {'multiline' in def ? (
          <Textarea rows={5} {...props} />
        ) : (
          <Input inputMode={key === 'pageCount' ? 'numeric' : undefined} {...props} />
        )}
      </Field>
    )
  }

  return (
    <div className="grid gap-6">
      <BookLookup
        isbn={isbn}
        onIsbnChange={setIsbn}
        onApply={requestApply}
        providers={providers}
        bookId={book?.id}
      />

      <form onSubmit={save} noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-[8rem_1fr]">
            <BookCover
              src={form.values.coverImageUrl.replace(/^http:/i, 'https:')}
              className="w-32"
            />
            <div className="grid gap-6">
              <div className="grid gap-4 sm:grid-cols-2">{MAIN_FIELDS.map(field)}</div>
              <details open={Boolean(book)}>
                <summary className="cursor-pointer text-sm font-medium">More details</summary>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">{MORE_FIELDS.map(field)}</div>
              </details>
            </div>
          </CardContent>
          <CardFooter className="flex-wrap justify-end gap-2">
            {error && (
              <p role="alert" className="mr-auto text-sm text-destructive">
                {error.message}{' '}
                {error.existing && (
                  <Link
                    href={`/books/${error.existing.id}`}
                    className="underline underline-offset-2"
                  >
                    Open it
                  </Link>
                )}
              </p>
            )}
            <Button
              variant="ghost"
              nativeButton={false}
              render={<Link href={book ? `/books/${book.id}` : '/books'} />}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !form.values.title.trim()}>
              {saving && <Spinner />}
              {book ? 'Save changes' : 'Add book'}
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
                <li key={key} className="wrap-anywhere">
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
