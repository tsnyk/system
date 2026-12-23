import { PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

/** While a page with a list of rows waits for Immich. */
export function ListLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton />
      <Skeleton className="h-10 w-full max-w-sm" />
      <Skeleton className="h-80 w-full rounded-[18px]" />
    </PageContainer>
  )
}
