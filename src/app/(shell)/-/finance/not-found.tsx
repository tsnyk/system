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

export default function FinanceNotFound() {
  return (
    <PageContainer className="justify-center">
      <Empty>
        <EmptyHeader className="*:animate-item">
          <EmptyMedia variant="icon">
            <FileQuestionIcon />
          </EmptyMedia>
          <EmptyTitle>Not found</EmptyTitle>
          <EmptyDescription>This does not exist or was deleted.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/-/finance" />}>
            Overview
          </Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  )
}
