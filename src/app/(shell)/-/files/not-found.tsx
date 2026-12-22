import Link from 'next/link'

import { FileQuestionIcon } from '@/components/icons'
import { EmptyState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export default function FilesNotFound() {
  return (
    <PageContainer className="justify-center">
      <EmptyState
        icon={<FileQuestionIcon />}
        title="Not found"
        description="This folder or file does not exist. It may have been moved, renamed or deleted."
        action={
          <Button variant="outline" nativeButton={false} render={<Link href="/-/files" />}>
            Back to all files
          </Button>
        }
      />
    </PageContainer>
  )
}
