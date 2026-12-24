'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

import {
  ArrowUpRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleOffIcon,
  HeartIcon,
  ScanBarcodeIcon,
  SearchIcon,
} from '@/components/icons'
import { CustomBackground } from '@/components/shell/custom-background'
import { SYSTEM_NAME, SystemIcon, type SystemLook } from '@/components/shell/system-brand'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { BOOKCHECK_SIGN_IN_PATH } from '@/lib/paths'
import { cn } from '@/lib/utils'
import { NO_BACKGROUNDS, type SystemBackgrounds } from '@/system/background/settings'

import {
  searchLibraryAction,
  type BookBrief,
  type IsbnCheckResult,
  type LibraryMatches,
} from '../actions'
import { googleQuery } from '../google-query'
import { stripIsbnFormatting } from '../isbn'
import { BooksMotif } from '../motif'
import { useBookInfo } from './use-book-info'
import { failure, useIsbnCheck, type CheckProblem } from './use-isbn-check'
import { volumeLabel } from '../volumes'
import { BookCover } from './book-cover'
import { BookcheckTitle } from './bookcheck-title'
import { BookDetails } from './book-details'
import { ScanDialog } from './scan-dialog'
import { WishIsbnButton } from './wish-isbn-button'

/** Anything with a letter in it, or a number far too short for an ISBN ("86", "1984"). */
const isTitle = (text: string) => /[^\dX]|^\d{1,4}$/.test(stripIsbnFormatting(text))

const onTouchScreen = () => window.matchMedia('(pointer: coarse)').matches

/** The dashboard is outside this web app, so its pages open next to it. */
const outside = { target: '_blank', rel: 'noopener' }

/** The whole Bookcheck web app: the answer in the middle, the controls within reach of a thumb. */
export function Bookcheck({
  system = { name: SYSTEM_NAME, iconUrl: null },
  backgrounds = NO_BACKGROUNDS,
}: {
  system?: Omit<SystemLook, 'accent'>
  backgrounds?: SystemBackgrounds
}) {
  const isbn = useIsbnCheck()
  const [matches, setMatches] = useState<LibraryMatches | null>(null)
  const [searching, setSearching] = useState(false)
  const [searchProblem, setSearchProblem] = useState<CheckProblem | null>(null)
  /** counts the title searches; answers to earlier ones are ignored */
  const latest = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  const problem = searchProblem ?? isbn.problem
  const invalid = problem?.kind === 'invalid'
  const answered = isbn.result !== null || matches !== null

  // On a phone the keyboard would cover the answer; elsewhere one can go on typing.
  useEffect(() => {
    if (!onTouchScreen()) input.current?.focus()
    else if (answered) input.current?.blur()
  }, [answered])

  const change = (value: string) => {
    latest.current++
    setMatches(null)
    setSearching(false)
    setSearchProblem(null)
    isbn.change(value)
  }

  const searchTitle = async () => {
    const search = ++latest.current
    setMatches(null)
    setSearchProblem(null)
    setSearching(true)
    const answer = await searchLibraryAction(isbn.text).catch(() => null)
    if (latest.current !== search) return
    setSearching(false)
    if (answer?.ok) setMatches(answer.data)
    else setSearchProblem(failure(answer))
  }

  const submit = () => {
    if (isTitle(isbn.text)) void searchTitle()
    else isbn.submit()
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col pt-[calc(var(--safe-top)+1rem)] pr-[calc(var(--safe-right)+1rem)] pb-[calc(var(--safe-bottom)+1rem)] pl-[calc(var(--safe-left)+1rem)]">
      <CustomBackground
        backgrounds={backgrounds}
        fallback={
          <div
            aria-hidden
            className="pointer-events-none fixed inset-0 -z-1 text-primary opacity-[0.1] [mask-image:radial-gradient(ellipse_at_center,transparent_20%,black_80%)]"
          >
            <BooksMotif className="size-full" />
          </div>
        }
      />

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6">
        <header className="flex items-center gap-2.5">
          <SystemIcon src={system.iconUrl} />
          <BookcheckTitle name={system.name} className="type-card-title" />
        </header>

        {/* The answer about a number starts at the top: it stays put while its details come in. */}
        <main className={cn('flex flex-1 flex-col gap-4', !isbn.result && 'justify-center')}>
          {/* Read aloud, so only the answer itself and not all that is known about the book. */}
          <div role="status">
            {isbn.busy || searching ? (
              <p className="flex animate-page items-center justify-center gap-3 text-base text-muted-foreground">
                <Spinner aria-hidden className="size-5" /> Checking…
              </p>
            ) : problem && !invalid ? (
              <Failed problem={problem} onRetry={submit} />
            ) : isbn.result ? (
              <Status key={isbn.result.isbn13} {...isbn.result} />
            ) : matches ? (
              <Matches {...matches} text={isbn.text.trim()} />
            ) : (
              <p className="text-center text-base text-balance text-muted-foreground">
                Scan a book to see if you already have it.
              </p>
            )}
          </div>
          {isbn.result && (
            <Answer
              key={isbn.result.isbn13}
              {...isbn.result}
              onChange={() => void isbn.refresh()}
            />
          )}
        </main>

        {/* Stays in reach while a long list of matches scrolls behind it. */}
        <div className="glass sticky bottom-[calc(var(--safe-bottom)+1rem)] z-10 grid gap-3 rounded-3xl p-3">
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
              // Ready for the next one: typing or a hardware scanner replaces the number.
              if (!onTouchScreen()) input.current?.select()
            }}
          >
            <InputGroup className="h-12 rounded-2xl pointer-coarse:h-12">
              <InputGroupAddon>
                <ScanBarcodeIcon />
              </InputGroupAddon>
              <InputGroupInput
                ref={input}
                aria-label="ISBN or title"
                aria-invalid={invalid}
                aria-describedby={invalid ? 'bookcheck-problem' : undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                placeholder="ISBN or title"
                // Below 16px iOS zooms into the field, on an iPad too.
                className="h-full text-base md:text-base"
                value={isbn.text}
                onFocus={(event) => {
                  if (answered) event.target.select()
                }}
                onChange={(event) => change(event.target.value)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton type="submit" size="icon-sm" aria-label="Check">
                  <SearchIcon />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            {invalid && (
              <FieldError id="bookcheck-problem" className="px-1">
                {problem.message}
              </FieldError>
            )}
          </form>
          <ScanDialog
            onScan={change}
            className="h-14 w-full border-transparent bg-primary text-base text-primary-foreground hover:bg-[color-mix(in_oklch,var(--primary),var(--foreground)_10%)] hover:text-primary-foreground aria-expanded:bg-primary aria-expanded:text-primary-foreground dark:border-transparent [&_svg]:size-5"
          />
        </div>
      </div>
    </div>
  )
}

/** The large sign and sentence that every answer starts with. */
function Verdict({
  icon,
  className,
  children,
}: {
  icon: ReactNode
  className: string
  children: ReactNode
}) {
  return (
    <>
      <span
        className={cn('grid size-20 place-items-center rounded-full [&_svg]:size-11', className)}
      >
        {icon}
      </span>
      <p className="type-title text-balance">{children}</p>
    </>
  )
}

/** Whether you have the book. It is there at once and never waits for the details below it. */
function Status({ book, wish }: IsbnCheckResult) {
  return (
    <div className="grid animate-pop justify-items-center gap-3 text-center">
      {book ? (
        <Verdict
          icon={<CircleCheckIcon />}
          className="size-16 bg-success/15 text-success [&_svg]:size-9"
        >
          In your library
        </Verdict>
      ) : (
        <Verdict
          icon={<CircleOffIcon />}
          className="size-16 bg-muted text-muted-foreground [&_svg]:size-9"
        >
          Not in your library
        </Verdict>
      )}
      {wish && (
        <p className="flex animate-pop items-center gap-2 rounded-full bg-primary/12 px-4 py-2 text-base font-medium">
          <HeartIcon className="size-5 text-primary" /> On your wishlist
        </p>
      )}
    </div>
  )
}

/** What is known about the book, and what to do with it. */
function Answer({
  onChange,
  ...checked
}: IsbnCheckResult & {
  /** the wishlist has changed */
  onChange: () => void
}) {
  const { isbn13, book, wish } = checked
  const { info, found, retry } = useBookInfo(checked)
  return (
    <div className="grid animate-pop gap-4">
      {/* Above the details: those take up more room once they are found, and would push it away. */}
      {!book && !wish && (
        <WishIsbnButton
          variant="default"
          size="lg"
          className="text-base"
          isbn={isbn13}
          found={found}
          onAdded={onChange}
        />
      )}
      <BookDetails
        isbn13={isbn13}
        info={info}
        onRetry={retry}
        className={cn(
          'rounded-2xl bg-card p-4 ring-1 ring-foreground/8 dark:ring-foreground/10',
          // As tall as the placeholder, so that the buttons stay where they are if little is found.
          info.lookup && 'min-h-62',
        )}
      />
      {/* Next to each other if they fit */}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          size="lg"
          className="flex-auto"
          nativeButton={false}
          render={
            <a
              href={
                book
                  ? `/-/books/${book.id}`
                  : `/-/books/new?${wish ? `wish=${wish.id}` : `isbn=${isbn13}`}`
              }
              {...outside}
            />
          }
        >
          {book ? 'Open book' : 'Add book'}
          <ArrowUpRightIcon />
        </Button>
        <GoogleButton query={googleQuery(info.values) || isbn13} className="flex-auto" />
      </div>
    </div>
  )
}

/** Only a link: Google learns nothing before it is opened. */
function GoogleButton({ query, className }: { query: string; className?: string }) {
  return (
    <Button
      variant="outline"
      size="lg"
      className={className}
      nativeButton={false}
      render={
        <a
          href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}
          target="_blank"
          rel="noopener noreferrer"
        />
      }
    >
      Search Google
      <ArrowUpRightIcon />
    </Button>
  )
}

function Series({ series, volumeNumber }: Pick<BookBrief, 'series' | 'volumeNumber'>) {
  const parts = [series, volumeNumber && volumeLabel(volumeNumber)].filter(Boolean)
  if (!parts.length) return null
  return <span className="wrap-anywhere text-muted-foreground">{parts.join(' · ')}</span>
}

function Matches({
  books,
  total,
  text,
}: LibraryMatches & {
  /** what was searched for */
  text: string
}) {
  if (!total) {
    return (
      <div className="grid animate-pop justify-items-center gap-4 text-center">
        <Verdict icon={<CircleOffIcon />} className="bg-muted text-muted-foreground">
          No match in your library
        </Verdict>
        <p className="text-base text-balance text-muted-foreground">
          Titles can be spelled differently. Scan the barcode to be sure.
        </p>
        <GoogleButton query={text} />
      </div>
    )
  }
  return (
    <div className="grid animate-pop gap-3">
      <p className="type-section flex items-center gap-2">
        <CircleCheckIcon className="size-5 shrink-0 text-success" />
        {total === 1 ? '1 match' : `${total} matches`} in your library
      </p>
      <ul className="grid divide-y overflow-hidden rounded-2xl border bg-card">
        {books.map((book) => (
          <li key={book.id}>
            <a
              href={`/-/books/${book.id}`}
              {...outside}
              className="flex min-h-14 items-center gap-3 px-3 py-2 transition-colors outline-none hover:bg-accent/60 focus-visible:bg-accent"
            >
              <BookCover src={book.coverImageUrl} className="w-9 self-center rounded-md" />
              <span className="grid min-w-0 flex-1">
                <span className="font-medium wrap-anywhere">{book.title}</span>
                <Series {...book} />
              </span>
              <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground" />
            </a>
          </li>
        ))}
      </ul>
      {total > books.length && (
        <p className="text-center text-muted-foreground">
          The first {books.length} are shown. Add a word to narrow it down.
        </p>
      )}
    </div>
  )
}

/** No answer. The field keeps its text, so the same book can be tried again. */
function Failed({ problem, onRetry }: { problem: CheckProblem; onRetry: () => void }) {
  return (
    <div className="grid animate-pop justify-items-center gap-4 text-center">
      <Verdict icon={<CircleAlertIcon />} className="bg-destructive/10 text-destructive">
        No answer
      </Verdict>
      <p className="text-base text-balance text-muted-foreground">{problem.message}</p>
      {problem.kind === 'signed-out' ? (
        <Button
          size="lg"
          variant="outline"
          nativeButton={false}
          render={<a href={BOOKCHECK_SIGN_IN_PATH} />}
        >
          Sign in
        </Button>
      ) : (
        <Button size="lg" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}
