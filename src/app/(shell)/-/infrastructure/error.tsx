'use client'

import Link from 'next/link'
import { useEffect } from 'react'

import { RotateCcwIcon } from '@/components/icons'
import { ErrorState, PageContainer } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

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
      <ErrorState
        title="Something went wrong"
        description="The page could not be loaded. Try again, and check the server logs if it keeps happening."
        reference={error.digest && `Reference: ${error.digest}`}
        action={
          <>
            <Button onClick={reset}>
              <RotateCcwIcon /> Try again
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/-/infrastructure" />}
            >
              Overview
            </Button>
          </>
        }
      />
    </PageContainer>
  )
}
