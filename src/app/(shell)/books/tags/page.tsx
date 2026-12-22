import type { Metadata } from 'next'

import { TermManager } from '@/apps/books/components/term-manager'
import { termsRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/page-header'

export const metadata: Metadata = { title: 'Tags' }

export default async function TagsPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-2xl">
      <PageHeader
        title="Tags"
        description="Your own labels. A book can have as many as you like."
      />
      <TermManager kind="tag" terms={await termsRepo.list('tag')} />
    </PageContainer>
  )
}
