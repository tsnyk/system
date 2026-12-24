'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { RotateCcwIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

export function RetryButton() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="outline"
      disabled={pending}
      focusableWhenDisabled
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? <Spinner /> : <RotateCcwIcon />} Try again
    </Button>
  )
}
