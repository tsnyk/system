import { PageContainer } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the list, so that the page of one purchase does not show these shapes.
export default function PurchasesLoading() {
  return (
    <PageContainer className="max-w-4xl" data-loading="" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-6 w-44" />
      </div>
      <Skeleton className="h-64 rounded-xl" />
      <Skeleton className="h-96 rounded-xl" />
    </PageContainer>
  )
}
