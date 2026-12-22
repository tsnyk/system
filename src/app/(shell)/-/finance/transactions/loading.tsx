import { PageContainer } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'

export default function TransactionsLoading() {
  return (
    <PageContainer className="max-w-4xl" data-loading="" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-8 w-60" />
      </div>
      <div className="grid gap-2">
        <Skeleton className="h-8 w-full" />
        <Skeleton className="hidden h-8 w-full md:block" />
      </div>
      <Skeleton className="h-5 w-64" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="grid gap-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-44 rounded-lg" />
        </div>
      ))}
    </PageContainer>
  )
}
