import { FileQuestionIcon } from '@/components/icons'
import Link from 'next/link'

import { PageContainer } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'

export default function ImmichNotFound() {
  return (
    <PageContainer className="justify-center">
      <Empty>
        <EmptyHeader className="*:animate-item">
          <EmptyMedia variant="icon">
            <FileQuestionIcon />
          </EmptyMedia>
          <EmptyTitle>Not found</EmptyTitle>
          <EmptyDescription>
            This photo, album or person is not in Immich, or was deleted.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/-/immich" />}>
            Back to the photos
          </Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  )
}
