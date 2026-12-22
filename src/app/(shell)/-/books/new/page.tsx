import type { Metadata } from 'next'

import { BookEditor } from '@/apps/books/components/book-editor'
import { validateIsbn } from '@/apps/books/isbn'
import { booksRepo, listProviders } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Add book' }

type Props = { searchParams: Promise<{ series?: string | string[]; isbn?: string | string[] }> }

export default async function NewBookPage({ searchParams }: Props) {
  await requireSession()
  const { series: given, isbn: givenIsbn } = await searchParams
  const series = typeof given === 'string' ? given.trim().slice(0, 500) : ''
  const isbn = typeof givenIsbn === 'string' ? (validateIsbn(givenIsbn).isbn13 ?? '') : ''
  const [providers, options] = await Promise.all([listProviders(), booksRepo.facets()])
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="Add book" />
      <BookEditor
        key={`${series} ${isbn}`}
        series={series}
        isbn={isbn}
        providers={providers}
        options={options}
      />
    </PageContainer>
  )
}
