import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

export default function SeriesLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton />
      <Skeleton className="h-10 w-full max-w-sm rounded-full" />
      <CardGridSkeleton count={6} card="h-36" />
    </PageContainer>
  )
}
