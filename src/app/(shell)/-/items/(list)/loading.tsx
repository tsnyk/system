import { Skeleton } from '@/components/ui/skeleton'
import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'

// In a route group with the list, so that item and form pages do not show this grid.
export default function ItemsLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <div className="grid gap-2">
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="hidden h-10 w-full md:block" />
      </div>
      <CardGridSkeleton count={12} min="xs" card="aspect-[4/5]" />
    </PageContainer>
  )
}
