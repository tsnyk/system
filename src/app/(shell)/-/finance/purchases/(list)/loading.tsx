import { PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the list, so that the page of one purchase does not show these shapes.
export default function PurchasesLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <Skeleton className="h-64 rounded-2xl" />
      <Skeleton className="h-96 rounded-2xl" />
    </PageContainer>
  )
}
