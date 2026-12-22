import type { Metadata } from 'next'

import { IsbnCheck } from '@/apps/books/components/isbn-check'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Check a book' }

export default async function CheckPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-2xl">
      <PageHeader title="Check a book" />
      <IsbnCheck />
    </PageContainer>
  )
}
