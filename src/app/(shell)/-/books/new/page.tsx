import type { Metadata } from 'next'

import { BookEditor } from '@/apps/books/components/book-editor'
import { booksRepo, listProviders } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Add book' }

type Props = { searchParams: Promise<{ series?: string | string[] }> }

export default async function NewBookPage({ searchParams }: Props) {
  await requireSession()
  const { series: given } = await searchParams
  const series = typeof given === 'string' ? given.trim().slice(0, 500) : ''
  const [providers, options] = await Promise.all([listProviders(), booksRepo.facets()])
  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Add book" />
      <BookEditor key={series} series={series} providers={providers} options={options} />
    </PageContainer>
  )
}
