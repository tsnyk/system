import type { Metadata } from 'next'

import { BookEditor } from '@/apps/books/components/book-editor'
import { listProviders } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Add book' }

export default async function NewBookPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-4xl">
      <PageHeader title="Add book" />
      <BookEditor providers={await listProviders()} />
    </PageContainer>
  )
}
