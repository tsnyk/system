import type { Metadata } from 'next'

import { IsbnCheck } from '@/apps/books/components/isbn-check'
import { requireSession } from '@/auth/session'
import { ArrowUpRightIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { BOOKCHECK_PATH } from '@/lib/paths'

export const metadata: Metadata = { title: 'Check a book' }

export default async function CheckPage() {
  await requireSession()
  return (
    <PageContainer className="max-w-[688px]">
      <PageHeader
        title="Check a book"
        actions={
          // A web app of its own, with its own layout: it opens next to the dashboard.
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href={BOOKCHECK_PATH} target="_blank" rel="noopener" />}
          >
            Open Bookcheck
            <ArrowUpRightIcon />
          </Button>
        }
      />
      <IsbnCheck />
    </PageContainer>
  )
}
