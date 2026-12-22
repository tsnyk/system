import type { Metadata } from 'next'

import { TermManager } from '@/apps/books/components/term-manager'
import { termsRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Tags' }

export default async function TagsPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader title="Tags" />
      <TermManager kind="tag" terms={await termsRepo.list('tag')} />
    </PageContainer>
  )
}
