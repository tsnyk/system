import type { Metadata } from 'next'

import { BookEditor } from '@/apps/books/components/book-editor'
import { validateIsbn } from '@/apps/books/isbn'
import { bookIdSchema } from '@/apps/books/schema'
import { booksRepo, listProviders, wishlistRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Add book' }

type Props = {
  searchParams: Promise<Partial<Record<'series' | 'isbn' | 'wish', string | string[]>>>
}

export default async function NewBookPage({ searchParams }: Props) {
  await requireSession()
  const { series: given, isbn: givenIsbn, wish: givenWish } = await searchParams
  const series = typeof given === 'string' ? given.trim().slice(0, 500) : ''
  const isbn = typeof givenIsbn === 'string' ? (validateIsbn(givenIsbn).isbn13 ?? '') : ''
  const wishId = typeof givenWish === 'string' ? bookIdSchema.safeParse(givenWish).data : undefined
  const [wish, providers, options] = await Promise.all([
    wishId ? wishlistRepo.get(wishId) : null,
    listProviders(),
    booksRepo.facets(),
  ])
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="Add book" />
      <BookEditor
        key={`${series} ${isbn} ${wish?.id ?? ''}`}
        series={series}
        isbn={isbn}
        wish={wish ?? undefined}
        providers={providers}
        options={options}
      />
    </PageContainer>
  )
}
