import type { Metadata } from 'next'
import Link from 'next/link'

import { booksRepo } from '@/apps/books/service'
import { requireSession } from '@/auth/session'
import { LayersIcon } from '@/components/icons'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

import { SeriesList } from './series-list'

export const metadata: Metadata = { title: 'Series' }

export default async function SeriesPage() {
  await requireSession()
  const series = await booksRepo.series()

  return (
    <PageContainer>
      <PageHeader title="Series" />
      {series.length > 0 ? (
        <SeriesList series={series} />
      ) : (
        <EmptyState
          icon={<LayersIcon />}
          title="No series yet"
          description="Books with the same series name are grouped here. The name is often filled in when a book is looked up. You can also type it yourself: open a book, press Edit and fill in Series and Volume."
          action={
            <Button variant="outline" nativeButton={false} render={<Link href="/-/books" />}>
              Open library
            </Button>
          }
        />
      )}
    </PageContainer>
  )
}
