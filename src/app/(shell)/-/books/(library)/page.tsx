import Link from 'next/link'

import { BookCover } from '@/apps/books/components/book-cover'
import { CleanupButton } from '@/apps/books/components/cleanup-button'
import { LibraryToolbar } from '@/apps/books/components/library-toolbar'
import { languageName } from '@/apps/books/language'
import { addBookHref, libraryHref, type LibraryQuery } from '@/apps/books/href'
import { bookListSchema } from '@/apps/books/schema'
import { booksRepo } from '@/apps/books/service'
import type { Book } from '@/apps/books/types'
import { volumeLabel } from '@/apps/books/volumes'
import { formatMoney } from '@/apps/finance/format'
import { requireSession } from '@/auth/session'
import { BookPlusIcon, ChevronLeftIcon, ChevronRightIcon, LibraryIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { CardGrid, EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function LibraryPage({ searchParams }: Props) {
  await requireSession()
  const params = await searchParams
  // A hand-edited, invalid URL falls back to the plain library.
  const parsed = bookListSchema.safeParse({ ...params, limit: undefined })
  const { page, limit, ...query } = parsed.data ?? bookListSchema.parse({})
  // The API's default is "recent"; the page starts by title, and a series by volume.
  if (!parsed.success || !params.sort) query.sort = query.series ? 'series' : 'title'
  const [list, { languages, ...facets }] = await Promise.all([
    booksRepo.list({ ...query, page, limit }),
    booksRepo.facets(),
  ])
  const narrowed = describeQuery(query)

  const addButton = (
    <Button nativeButton={false} render={<Link href={addBookHref(query.series)} />}>
      <BookPlusIcon /> Add book
    </Button>
  )

  if (list.total === 0 && !narrowed) {
    return (
      <PageContainer>
        <PageHeader title="Library" />
        <EmptyState
          icon={<LibraryIcon />}
          title="No books yet"
          description="Scan or type an ISBN and the details are looked up for you."
          action={addButton}
        />
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Library"
        description={
          <span className="wrap-anywhere">
            {list.total} {list.total === 1 ? 'book' : 'books'} {narrowed}
            {list.totalPrice && ` • ${formatMoney(list.totalPrice)}`}
          </span>
        }
        actions={
          <>
            <CleanupButton />
            {addButton}
          </>
        }
      />
      <LibraryToolbar query={query} facets={facets} languages={languageChoices(languages, query)} />

      {list.total === 0 ? (
        <EmptyState
          className="transition-opacity peer-data-pending:opacity-50"
          title="No matching books"
          description={
            query.q
              ? 'Every word has to match. Try fewer words or filters.'
              : 'Nothing has this combination of filters.'
          }
          action={
            <>
              {query.q && describeQuery({ ...query, q: '' }) && (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link href={libraryHref({ q: query.q })} />}
                >
                  Clear filters
                </Button>
              )}
              <Button variant="outline" nativeButton={false} render={<Link href="/-/books" />}>
                Show all books
              </Button>
            </>
          }
        />
      ) : (
        <CardGrid
          list
          min="xs"
          className="transition-opacity duration-200 peer-data-pending:opacity-50"
        >
          {list.books.map((book) => (
            <li key={book.id} className="min-w-0 animate-item">
              <BookCard
                book={book}
                showCategory={!query.category}
                showVolume={Boolean(query.series)}
              />
            </li>
          ))}
        </CardGrid>
      )}

      {list.totalPages > 1 && (
        <nav aria-label="Pages" className="mt-auto flex items-center justify-center gap-4 pt-4">
          <PageLink
            href={list.page > 1 ? libraryHref({ ...query, page: list.page - 1 }) : null}
            label="Previous page"
          >
            <ChevronLeftIcon />
          </PageLink>
          <span key={list.page} className="animate-pop text-sm text-muted-foreground">
            Page {list.page} of {list.totalPages}
          </span>
          <PageLink
            href={
              list.page < list.totalPages ? libraryHref({ ...query, page: list.page + 1 }) : null
            }
            label="Next page"
          >
            <ChevronRightIcon />
          </PageLink>
        </nav>
      )}
    </PageContainer>
  )
}

type Filters = Omit<LibraryQuery, 'page' | 'sort'>

/** What the list is narrowed to, after "12 books", e.g. "in One Piece, by Oda". Empty if nothing. */
function describeQuery({ q, category, tag, series, author, publisher, language }: Filters) {
  return [
    series && `in ${series}`,
    category && `in ${category}`,
    tag && `tagged ${tag}`,
    author && `by ${author}`,
    publisher && `from ${publisher}`,
    language && `in ${languageName(language)}`,
    q && `matching “${q}”`,
  ]
    .filter(Boolean)
    .join(', ')
}

/** Also names a language from the URL that no book has. */
function languageChoices(languages: string[], { language }: Filters) {
  const known = languages.some((value) => value.toLowerCase() === language?.toLowerCase())
  const values = language && !known ? [...languages, language] : languages
  return values.map((value) => ({ value, label: languageName(value) }))
}

function BookCard({
  book,
  showCategory,
  showVolume,
}: {
  book: Book
  showCategory: boolean
  showVolume: boolean
}) {
  return (
    <Link
      href={`/-/books/${book.id}`}
      className="grid h-full content-start gap-3 rounded-2xl bg-card p-2 pb-3 text-card-foreground ring-1 ring-foreground/8 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 dark:ring-foreground/10"
    >
      <div className="relative">
        <BookCover src={book.coverImageUrl} className="w-full" />
        {showCategory && book.category && (
          <Badge
            variant="secondary"
            className="absolute top-1.5 left-1.5 max-w-[calc(100%-0.75rem)]"
          >
            <span className="truncate">{book.category}</span>
          </Badge>
        )}
      </div>
      <div className="grid gap-0.5 px-1.5">
        {showVolume && book.volumeNumber && (
          <p className="type-card-title font-semibold wrap-anywhere">
            {volumeLabel(book.volumeNumber)}
          </p>
        )}
        <p className="line-clamp-2 font-medium wrap-anywhere">{book.title}</p>
        <p className="type-caption line-clamp-1 text-muted-foreground">
          {book.authors.join(', ') || book.publisher}
        </p>
      </div>
    </Link>
  )
}

function PageLink({
  href,
  label,
  children,
}: {
  href: string | null
  label: string
  children: React.ReactNode
}) {
  if (!href) {
    return (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {children}
      </Button>
    )
  }
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      nativeButton={false}
      render={<Link href={href} />}
    >
      {children}
    </Button>
  )
}
