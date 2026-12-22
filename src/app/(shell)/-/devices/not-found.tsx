import Link from 'next/link'

import { FileQuestionIcon } from '@/components/icons'
import { EmptyState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export default function DeviceNotFound() {
  return (
    <PageContainer className="justify-center">
      <EmptyState
        icon={<FileQuestionIcon />}
        title="Not found"
        description="This device does not exist or was deleted."
        action={
          <Button variant="outline" nativeButton={false} render={<Link href="/-/devices" />}>
            Back to all devices
          </Button>
        }
      />
    </PageContainer>
  )
}
