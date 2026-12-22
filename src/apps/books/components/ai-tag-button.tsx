'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { SparklesIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

import { requestTags } from '../request-tags'

const CHECK_EVERY_MS = 3_000
const CHECKS = 10

/** `expected`: the book was added just now and its tags are being looked up on the server. */
export function AiTagButton({ id, expected }: { id: number; expected: boolean }) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [checks, setChecks] = useState(0)
  const waiting = expected && checks < CHECKS

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => {
      setChecks((count) => count + 1)
      router.refresh()
    }, CHECK_EVERY_MS)
    return () => clearTimeout(timer)
  }, [waiting, checks, router])

  const find = async () => {
    setAsking(true)
    try {
      const { changed } = await requestTags({ id })
      toast.success(changed ? 'Tags added.' : 'No new tags found.')
      router.refresh()
    } catch (error) {
      toast.error((error as Error).message)
    }
    setAsking(false)
  }

  const busy = asking || waiting
  return (
    <Button variant="outline" disabled={busy} onClick={find}>
      {busy ? <Spinner /> : <SparklesIcon />} {busy ? 'Finding tags…' : 'Find tags'}
    </Button>
  )
}
