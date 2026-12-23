import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

export default function WishlistLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <div className="grid gap-2">
        <Skeleton className="h-10 w-full rounded-full" />
        <Skeleton className="hidden h-10 w-full md:block" />
      </div>
      <CardGridSkeleton min="lg" card="h-48" />
    </PageContainer>
  )
}
