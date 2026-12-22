import Link from 'next/link'

import { FileQuestionIcon } from '@/components/icons'
import { EmptyState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export default function BookNotFound() {
  return (
    <PageContainer className="justify-center">
      <EmptyState
        icon={<FileQuestionIcon />}
        title="Not found"
        description="This book does not exist or was deleted."
        action={
          <Button variant="outline" nativeButton={false} render={<Link href="/-/books" />}>
            Back to library
          </Button>
        }
      />
    </PageContainer>
  )
}
