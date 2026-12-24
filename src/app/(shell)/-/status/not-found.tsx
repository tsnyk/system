import Link from 'next/link'

import { FileQuestionIcon } from '@/components/icons'
import { EmptyState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export default function MonitorNotFound() {
  return (
    <PageContainer className="justify-center">
      <EmptyState
        icon={<FileQuestionIcon />}
        title="Not found"
        description="This monitor does not exist or was deleted."
        action={
          <Button variant="outline" nativeButton={false} render={<Link href="/-/status" />}>
            Back to all monitors
          </Button>
        }
      />
    </PageContainer>
  )
}
