import Link from 'next/link'

import { FileQuestionIcon } from '@/components/icons'
import { EmptyState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export default function AdminNotFound() {
  return (
    <PageContainer className="justify-center">
      <EmptyState
        icon={<FileQuestionIcon />}
        title="Not found"
        description="This item does not exist or was deleted."
        action={
          <Button variant="outline" render={<Link href="/-/cms" />}>
            Back to dashboard
          </Button>
        }
      />
    </PageContainer>
  )
}
