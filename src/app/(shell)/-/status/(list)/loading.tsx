import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the list, so that the pages below do not show it.
export default function StatusLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <CardGridSkeleton count={3} min="sm" card="h-20" />
      <Skeleton className="h-10 w-full rounded-full" />
      <Skeleton className="h-96 rounded-2xl" />
    </PageContainer>
  )
}
