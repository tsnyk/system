import { FormSkeleton, PageContainer, PageHeaderSkeleton } from '@/components/shell/page'

export default function ImmichLoading() {
  return (
    <PageContainer data-loading="" aria-busy="true" aria-label="Loading">
      <PageHeaderSkeleton action />
      <FormSkeleton sections={4} />
    </PageContainer>
  )
}
