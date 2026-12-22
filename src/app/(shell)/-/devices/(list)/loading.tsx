import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the list, so that device and form pages do not show this grid.
export default function DevicesLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <div className="grid gap-2">
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="hidden h-10 w-full max-w-2xl md:block" />
      </div>
      <CardGridSkeleton count={9} card="h-[88px]" />
    </PageContainer>
  )
}
