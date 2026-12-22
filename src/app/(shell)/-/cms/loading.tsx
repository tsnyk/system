import { PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

export default function AdminLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <Skeleton className="h-10 w-full max-w-sm rounded-full" />
      <div className="grid gap-px overflow-hidden rounded-2xl ring-1 ring-foreground/8 dark:ring-foreground/10">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-none" />
        ))}
      </div>
    </PageContainer>
  )
}
