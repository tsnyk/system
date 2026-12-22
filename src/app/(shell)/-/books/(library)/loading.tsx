import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the library page, so that book and form pages do not show this grid.
export default function LibraryLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <div className="grid gap-2">
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="hidden h-10 w-full max-w-2xl rounded-[10px] md:block" />
      </div>
      <CardGridSkeleton min="xs" count={12} card="aspect-[2/3.6]" />
    </PageContainer>
  )
}
