import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

export default function FilesSearchLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton />
      <Skeleton className="h-10 w-full max-w-md rounded-full" />
      <CardGridSkeleton count={8} min="xs" card="h-44" />
    </PageContainer>
  )
}
