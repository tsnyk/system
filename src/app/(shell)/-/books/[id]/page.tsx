import type { Metadata } from 'next'
import Link from 'next/link'

import { expectsTags } from '@/apps/books/ai/tagger'
import { AiTagButton } from '@/apps/books/components/ai-tag-button'
import { BookCover } from '@/apps/books/components/book-cover'
import { DeleteBookButton } from '@/apps/books/components/delete-book-button'
import { getBookOr404 } from '@/apps/books/get-book'
import { languageName } from '@/apps/books/language'
import { libraryHref } from '@/apps/books/library-href'
import type { Book, BookQuery } from '@/apps/books/types'
import { ArrowLeftIcon, PencilIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { formatDay, formatMoney } from '@/lib/format'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getBookOr404((await params).id)).title }
}

export default async function BookPage({ params }: Props) {
  const book = await getBookOr404((await params).id)
  const sources = [
    ...new Map(Object.values(book.metadataSources).map((s) => [s.providerId, s])).values(),
  ]
  const facts: [string, React.ReactNode][] = [
    ['Category', book.category && <LibraryLink name={book.category} by="category" />],
    ['Tags', book.tags.length > 0 && <TagLinks tags={book.tags} />],
    ['Series', book.series && <LibraryLink name={book.series} by="series" />],
    ['Volume', book.volumeNumber],
    ['Authors', book.authors.length > 0 && <LibraryLinks names={book.authors} by="author" />],
    [
      'Translators',
      book.translators.length > 0 && <LibraryLinks names={book.translators} by="q" />,
    ],
    ['Publisher', book.publisher && <LibraryLink name={book.publisher} by="publisher" />],
    ['ISBN', isbnText(book)],
    ['Published', book.publicationDate],
    ['Pages', book.pageCount],
    ['Price', book.price && formatMoney(book.price, 'THB')],
    ['Bought', book.purchasedOn && formatDay(book.purchasedOn)],
    ['Language', book.language && languageName(book.language)],
    ['Format', book.format],
    ['Edition', book.edition],
    ['Original title', book.originalTitle],
    ['Original publisher', book.originalPublisher],
    ['Original language', book.originalLanguage && languageName(book.originalLanguage)],
    ['Also known as', book.alternativeTitles.join('; ')],
    ['Country', book.country],
  ]
  const shown = facts.filter(([, value]) => value)

  return (
    <PageContainer className="max-w-4xl">
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        nativeButton={false}
        render={<Link href="/-/books" />}
      >
        <ArrowLeftIcon className="transition-transform group-hover/button:-translate-x-0.5" />{' '}
        Library
      </Button>
      <div className="grid gap-6 sm:grid-cols-[12rem_1fr] sm:gap-8">
        <BookCover src={book.coverImageUrl} className="w-40 animate-item sm:w-full" />
        <div className="grid content-start gap-6 *:animate-item">
          <PageHeader
            title={<span className="wrap-anywhere">{book.title}</span>}
            description={book.subtitle}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`/-/books/${book.id}/edit`} />}
            >
              <PencilIcon /> Edit
            </Button>
            <AiTagButton id={book.id} expected={await expectsTags(book)} />
            <DeleteBookButton id={book.id} title={book.title} />
          </div>
          {shown.length > 0 && (
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              {shown.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="mb-2 wrap-anywhere sm:mb-0">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {book.description && (
            <p className="max-w-prose text-sm leading-relaxed whitespace-pre-line">
              {book.description}
            </p>
          )}
          {[...book.genres, ...book.subjects].length > 0 && (
            <ul className="flex flex-wrap gap-1.5 *:animate-pop">
              {[...new Set([...book.genres, ...book.subjects])].map((tag) => (
                <li key={tag}>
                  <Badge variant="outline">{tag}</Badge>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Added <LocalTime value={book.createdAt} />
            {sources.length > 0 && ' · Details from '}
            {sources.map((source, i) => (
              <span key={source.providerId}>
                {i > 0 && ', '}
                {source.url ? (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    {source.providerName}
                  </a>
                ) : (
                  source.providerName
                )}
              </span>
            ))}
          </p>
        </div>
      </div>
    </PageContainer>
  )
}

type Filter = keyof Pick<BookQuery, 'q' | 'category' | 'tag' | 'series' | 'author' | 'publisher'>

const filterHref = (by: Filter, name: string) =>
  libraryHref({ [by]: name, ...(by === 'series' && { sort: 'series' }) })

/** Opens the library with the books that share this name. */
function LibraryLink({ name, by }: { name: string; by: Filter }) {
  return (
    <Link href={filterHref(by, name)} className="underline-offset-2 hover:underline">
      {name}
    </Link>
  )
}

function LibraryLinks({ names, by }: { names: string[]; by: Filter }) {
  return names.map((name, i) => (
    <span key={name}>
      {i > 0 && '; '}
      <LibraryLink name={name} by={by} />
    </span>
  ))
}

function TagLinks({ tags }: { tags: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag} className="max-w-full">
          <Badge
            variant="secondary"
            size="lg"
            className="max-w-full hover:bg-secondary/70"
            render={<Link href={filterHref('tag', tag)} />}
          >
            <span className="truncate">{tag}</span>
          </Badge>
        </li>
      ))}
    </ul>
  )
}

function isbnText({ isbn13, isbn10 }: Book) {
  if (!isbn13) return null
  return (
    <span className="font-mono">
      {isbn13}
      {isbn10 && <span className="text-muted-foreground"> / {isbn10}</span>}
    </span>
  )
}
