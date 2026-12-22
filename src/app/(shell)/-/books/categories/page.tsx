import type { Metadata } from 'next'

import { TermManager } from '@/apps/books/components/term-manager'
import { termsRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Categories' }

export default async function CategoriesPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="Categories" />
      <TermManager kind="category" terms={await termsRepo.list('category')} />
    </PageContainer>
  )
}
