'use client'

import { CircleAlertIcon, RotateCcwIcon } from '@/components/icons'
import Link from 'next/link'
import { useEffect } from 'react'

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

export default function InfrastructureError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <PageContainer className="justify-center">
      <Empty>
        <EmptyHeader className="stagger *:animate-item">
          <EmptyMedia variant="icon">
            <CircleAlertIcon className="animate-shake" />
          </EmptyMedia>
          <EmptyTitle>Something went wrong</EmptyTitle>
          <EmptyDescription>
            The page could not be loaded. Try again, and check the server logs if it keeps
            happening.
            {error.digest && (
              <span className="mt-2 block font-mono text-xs">Reference: {error.digest}</span>
            )}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center">
          <Button onClick={reset}>
            <RotateCcwIcon /> Try again
          </Button>
          <Button variant="outline" nativeButton={false} render={<Link href="/infrastructure" />}>
            Overview
          </Button>
        </EmptyContent>
      </Empty>
    </PageContainer>
  )
}
