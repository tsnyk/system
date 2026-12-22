import type { Metadata } from 'next'
import Link from 'next/link'

import { BookCover } from '@/apps/books/components/book-cover'
import { DeleteBookButton } from '@/apps/books/components/delete-book-button'
import { getBookOr404 } from '@/apps/books/get-book'
import { libraryHref } from '@/apps/books/library-href'
import type { Book } from '@/apps/books/types'
import { ArrowLeftIcon, PencilIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'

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
    ['Series', book.series && <SearchLink term={book.series} sort="series" />],
    ['Volume', book.volumeNumber],
    ['Authors', <SearchLinks key="authors" terms={book.authors} />],
    ['Translators', <SearchLinks key="translators" terms={book.translators} />],
    ['Publisher', book.publisher && <SearchLink term={book.publisher} />],
    ['ISBN', isbnText(book)],
    ['Published', book.publicationDate],
    ['Pages', book.pageCount],
    ['Language', languageName(book.language)],
    ['Format', book.format],
    ['Edition', book.edition],
    ['Original title', book.originalTitle],
    ['Original publisher', book.originalPublisher],
    ['Original language', languageName(book.originalLanguage)],
    ['Also known as', book.alternativeTitles.join('; ')],
    ['Country', book.country],
  ]
  const shown = facts.filter(
    ([label, value]) =>
      value &&
      !(label === 'Authors' && book.authors.length === 0) &&
      !(label === 'Translators' && book.translators.length === 0),
  )

  return (
    <PageContainer className="max-w-4xl">
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        nativeButton={false}
        render={<Link href="/books" />}
      >
        <ArrowLeftIcon className="transition-transform group-hover/button:-translate-x-0.5" />{' '}
        Library
      </Button>
      <div className="grid gap-6 sm:grid-cols-[12rem_1fr] sm:gap-8">
        <BookCover src={book.coverImageUrl} className="w-40 animate-item sm:w-full" />
        <div className="stagger grid content-start gap-6 *:animate-item">
          <PageHeader
            title={<span className="wrap-anywhere">{book.title}</span>}
            description={book.subtitle}
          />
          <div className="flex gap-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`/books/${book.id}/edit`} />}
            >
              <PencilIcon /> Edit
            </Button>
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
            <ul className="stagger flex flex-wrap gap-1.5 *:animate-pop">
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

function SearchLink({ term, sort = 'recent' }: { term: string; sort?: 'recent' | 'series' }) {
  return (
    <Link href={libraryHref({ q: term, sort })} className="underline-offset-2 hover:underline">
      {term}
    </Link>
  )
}

function SearchLinks({ terms }: { terms: string[] }) {
  return terms.map((term, i) => (
    <span key={term}>
      {i > 0 && '; '}
      <SearchLink term={term} />
    </span>
  ))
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

function languageName(code: string | null) {
  if (!code) return null
  try {
    return new Intl.DisplayNames('en', { type: 'language' }).of(code) ?? code
  } catch {
    return code // free text, not a language code
  }
}
