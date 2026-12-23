'use client'

import Link from 'next/link'
import { useRef } from 'react'

import { CircleCheckIcon, CircleOffIcon, HeartIcon, ScanBarcodeIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { formatMoney } from '@/lib/format'

import type { BookBrief, IsbnCheckResult } from '../actions'
import { useIsbnCheck } from '../use-isbn-check'
import { volumeLabel } from '../volumes'
import { BookCover } from './book-cover'
import { ScanDialog } from './scan-dialog'
import { WishIsbnButton } from './wish-isbn-button'

/** Tells whether a book is in the library or on the wishlist. Asks only our own database, so it starts by itself. */
export function IsbnCheck() {
  const { text, result, problem, busy, change, submit, refresh } = useIsbnCheck()
  const input = useRef<HTMLInputElement>(null)

  return (
    <div className="grid gap-6">
      <Card>
        <CardContent>
          <Field data-invalid={problem !== null}>
            <FieldLabel htmlFor="check-isbn">ISBN</FieldLabel>
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                submit()
                // Ready for the next one: typing or a hardware scanner replaces the number.
                input.current?.select()
              }}
            >
              <InputGroup>
                <InputGroupAddon>{busy ? <Spinner /> : <ScanBarcodeIcon />}</InputGroupAddon>
                <InputGroupInput
                  ref={input}
                  id="check-isbn"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                  placeholder="978…"
                  className="font-mono"
                  aria-invalid={problem !== null}
                  value={text}
                  onChange={(event) => change(event.target.value)}
                />
              </InputGroup>
              <ScanDialog onScan={(isbn13) => change(isbn13)} />
            </form>
            {problem && <FieldError>{problem.message}</FieldError>}
          </Field>
        </CardContent>
      </Card>
      <div role="status">
        {result && <Result key={result.isbn13} {...result} onChange={() => void refresh()} />}
      </div>
    </div>
  )
}

function Result({
  isbn13,
  book,
  wish,
  onChange,
}: IsbnCheckResult & {
  /** the wishlist has changed */
  onChange: () => void
}) {
  return (
    <Card className="animate-pop">
      <CardContent className="grid gap-4">
        <p className="type-section flex items-center gap-2">
          {book ? (
            <>
              <CircleCheckIcon className="size-5 shrink-0 text-success" /> In your library
            </>
          ) : (
            <>
              <CircleOffIcon className="size-5 shrink-0 text-muted-foreground" /> Not in your
              library
            </>
          )}
        </p>
        {book ? (
          <Link
            href={`/-/books/${book.id}`}
            className="-m-2 flex gap-4 rounded-xl p-2 transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Brief book={book} isbn13={isbn13} />
          </Link>
        ) : (
          <>
            {wish && (
              <div className="grid gap-3">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <HeartIcon className="size-4 shrink-0 text-primary" /> On your wishlist
                  {wish.price && (
                    <span className="ml-auto font-normal text-muted-foreground tabular-nums">
                      {formatMoney(wish.price, wish.currency)}
                    </span>
                  )}
                </p>
                <div className="flex gap-4">
                  <Brief book={wish} isbn13={isbn13} />
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {!wish && (
                <>
                  <span className="mr-auto font-mono text-sm text-muted-foreground">{isbn13}</span>
                  <WishIsbnButton isbn={isbn13} onAdded={onChange} />
                </>
              )}
              <Button
                nativeButton={false}
                render={
                  <Link href={`/-/books/new?${wish ? `wish=${wish.id}` : `isbn=${isbn13}`}`} />
                }
              >
                Add book
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function Brief({ book, isbn13 }: { book: BookBrief; isbn13: string }) {
  return (
    <>
      <BookCover src={book.coverImageUrl} className="w-20 shrink-0" />
      <span className="grid min-w-0 content-start gap-1 text-sm">
        <span className="font-medium wrap-anywhere">{book.title}</span>
        {book.series && (
          <span className="wrap-anywhere text-muted-foreground">
            {book.series}
            {book.volumeNumber && ` · ${volumeLabel(book.volumeNumber)}`}
          </span>
        )}
        <span className="font-mono text-xs text-muted-foreground">{isbn13}</span>
      </span>
    </>
  )
}
