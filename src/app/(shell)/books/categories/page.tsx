import type { Metadata } from 'next'

import { TermManager } from '@/apps/books/components/term-manager'
import { termsRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Categories' }

export default async function CategoriesPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-2xl">
      <PageHeader
        title="Categories"
        description="What kind of book it is. Each book can have one."
      />
      <TermManager kind="category" terms={await termsRepo.list('category')} />
    </PageContainer>
  )
}
