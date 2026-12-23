import { CardGridSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'

export default function ImmichLoading() {
  return (
    <PageContainer
      data-loading=""
      aria-busy="true"
      aria-label="Loading"
      className="max-w-none px-2 pt-3 md:px-3"
    >
      <PageHeaderSkeleton action />
      <CardGridSkeleton count={18} min="xs" card="aspect-square" />
    </PageContainer>
  )
}
