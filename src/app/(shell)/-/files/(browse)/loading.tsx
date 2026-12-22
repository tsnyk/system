import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

// In a route group with the folder page, so the file page and search do not show this grid.
export default function FilesLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <Skeleton className="h-10 w-full max-w-sm rounded-full" />
      <CardGridSkeleton count={12} min="xs" card="h-44" />
    </PageContainer>
  )
}
