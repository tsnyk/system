import { PageContainer } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the library page, so that book and form pages do not show this grid.
export default function LibraryLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="grid gap-2">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="hidden h-8 w-full md:block" />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="grid gap-2">
            <Skeleton className="aspect-2/3" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ))}
      </div>
    </PageContainer>
  )
}
