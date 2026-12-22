import type { Metadata } from 'next'
import Link from 'next/link'

import { booksRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { LayersIcon } from '@/components/icons'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

import { SeriesList } from './series-list'

export const metadata: Metadata = { title: 'Series' }

export default async function SeriesPage() {
  await requireSession()
  const series = await booksRepo.series()

  return (
    <PageContainer>
      <PageHeader
        title="Series"
        description="Books that belong together, and the volumes you have"
      />
      {series.length > 0 ? (
        <SeriesList series={series} />
      ) : (
        <Empty className="border">
          <EmptyHeader className="stagger *:animate-item">
            <EmptyMedia variant="icon">
              <LayersIcon />
            </EmptyMedia>
            <EmptyTitle>No series yet</EmptyTitle>
            <EmptyDescription>
              Books with the same series name are grouped here. The name is often filled in when a
              book is looked up. You can also type it yourself: open a book, press Edit and fill in
              Series and Volume.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" nativeButton={false} render={<Link href="/books" />}>
              Open library
            </Button>
          </EmptyContent>
        </Empty>
      )}
    </PageContainer>
  )
}
