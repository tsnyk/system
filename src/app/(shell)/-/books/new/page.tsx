import type { Metadata } from 'next'

import { BookEditor } from '@/apps/books/components/book-editor'
import { booksRepo, listProviders } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Add book' }

export default async function NewBookPage() {
  await requireSession()
  const [providers, options] = await Promise.all([listProviders(), booksRepo.facets()])
  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Add book" />
      <BookEditor providers={providers} options={options} />
    </PageContainer>
  )
}
