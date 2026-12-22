import { FileQuestionIcon } from '@/components/icons'
import Link from 'next/link'

import { PageContainer } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'

export default function AdminNotFound() {
  return (
    <PageContainer className="justify-center">
      <Empty className="stagger *:animate-item">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileQuestionIcon />
          </EmptyMedia>
          <EmptyTitle>Not found</EmptyTitle>
          <EmptyDescription>This item does not exist or was deleted.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" render={<Link href="/cms" />}>
            Back to dashboard
          </Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  )
}
