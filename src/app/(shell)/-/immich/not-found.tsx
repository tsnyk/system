import Link from '@/apps/immich/components/link'
import { FileQuestionIcon } from '@/components/icons'
import { EmptyState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export default function ImmichNotFound() {
  return (
    <PageContainer className="justify-center">
      <EmptyState
        icon={<FileQuestionIcon />}
        title="Not found"
        description="This photo, album or person is not in Immich, or was deleted."
        action={
          <Button variant="outline" nativeButton={false} render={<Link href="/-/immich" />}>
            Back to the photos
          </Button>
        }
      />
    </PageContainer>
  )
}
