import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ImmichPage } from '@/apps/immich/components/page'
import { SearchView } from '@/apps/immich/components/search-view'
import { requireSession } from '@/auth/session'
import { Skeleton } from '@/components/ui/skeleton'

export const metadata: Metadata = { title: 'Search' }

export default async function ImmichSearchPage() {
  await requireSession()
  return (
    <ImmichPage
      title="Search"
      description="Find photos by what is in them, where they were taken or their file name."
    >
      <Suspense fallback={<Skeleton className="h-10 w-full max-w-sm rounded-full" />}>
        <SearchView />
      </Suspense>
    </ImmichPage>
  )
}
