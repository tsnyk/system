import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'

export default function ImmichLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <CardGridSkeleton count={12} min="xs" card="h-44" />
    </PageContainer>
  )
}
