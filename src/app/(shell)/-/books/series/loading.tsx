import { PageContainer } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'

export default function SeriesLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-4 w-64" />
      </div>
      <Skeleton className="h-8 w-full" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
    </PageContainer>
  )
}
