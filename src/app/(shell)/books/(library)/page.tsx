import Link from 'next/link'

import { BookCover } from '@/apps/books/components/book-cover'
import { LibraryToolbar } from '@/apps/books/components/library-toolbar'
import { libraryHref } from '@/apps/books/library-href'
import { bookListSchema } from '@/apps/books/schema'
import { booksRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { BookPlusIcon, ChevronLeftIcon, ChevronRightIcon, LibraryIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function LibraryPage({ searchParams }: Props) {
  await requireSession()
  const { q: rawQ, sort: rawSort, page: rawPage } = await searchParams
  // A hand-edited, invalid URL falls back to the plain library.
  const query = bookListSchema.safeParse({ q: rawQ, sort: rawSort, page: rawPage })
  const { q, sort, page, limit } = query.data ?? bookListSchema.parse({})
  const list = await booksRepo.list({ q, sort, page, limit })
  const count = `${list.total} ${list.total === 1 ? 'book' : 'books'}`

  const addButton = (
    <Button nativeButton={false} render={<Link href="/books/new" />}>
      <BookPlusIcon /> Add book
    </Button>
  )

  if (list.total === 0 && !q) {
    return (
      <PageContainer>
        <Empty className="border">
          <EmptyHeader className="stagger *:animate-item">
            <EmptyMedia variant="icon">
              <LibraryIcon />
            </EmptyMedia>
            <EmptyTitle>No books yet</EmptyTitle>
            <EmptyDescription>
              Scan or type an ISBN and the details are looked up for you.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>{addButton}</EmptyContent>
        </Empty>
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Library"
        description={q ? `${count} matching “${q}”` : count}
        actions={addButton}
      />
      <LibraryToolbar key={q} q={q} sort={sort} />

      {list.total === 0 ? (
        <Empty className="animate-pop border transition-opacity peer-data-pending:opacity-50">
          <EmptyHeader>
            <EmptyTitle>No matching books</EmptyTitle>
            <EmptyDescription>Every word has to match. Try fewer words.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={libraryHref({ q: '', sort })} />}
            >
              Show all books
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="stagger grid transition-opacity duration-200 peer-data-pending:opacity-50 grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {list.books.map((book) => (
            <li key={book.id} className="animate-item">
              <Link
                href={`/books/${book.id}`}
                className="group/book lift grid gap-2 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <BookCover
                  src={book.coverImageUrl}
                  className="w-full transition-shadow duration-200 group-hover/book:shadow-lg"
                />
                <div className="grid gap-0.5 text-sm">
                  <p className="line-clamp-2 font-medium wrap-anywhere">{book.title}</p>
                  <p className="line-clamp-1 text-muted-foreground">
                    {book.authors.join(', ') || book.publisher}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {list.totalPages > 1 && (
        <nav aria-label="Pages" className="mt-auto flex items-center justify-center gap-4 pt-4">
          <PageLink
            href={list.page > 1 ? libraryHref({ q, sort, page: list.page - 1 }) : null}
            label="Previous page"
          >
            <ChevronLeftIcon className="transition-transform group-hover/button:-translate-x-0.5" />
          </PageLink>
          <span key={list.page} className="animate-pop text-sm text-muted-foreground">
            Page {list.page} of {list.totalPages}
          </span>
          <PageLink
            href={
              list.page < list.totalPages ? libraryHref({ q, sort, page: list.page + 1 }) : null
            }
            label="Next page"
          >
            <ChevronRightIcon className="transition-transform group-hover/button:translate-x-0.5" />
          </PageLink>
        </nav>
      )}
    </PageContainer>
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
