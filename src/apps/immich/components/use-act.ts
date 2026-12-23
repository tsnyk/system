'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'

type Result = { ok: true; data?: unknown } | { ok: false; error: string }

/**
 * Runs a server action, says how it went and calls `after` when it worked. The page reads its data
 * again by itself (the actions revalidate it). `pending` is true until the new data is shown.
 */
export function useAct() {
  const [pending, startTransition] = useTransition()
  const act = (call: () => Promise<Result>, done?: string, after?: () => void) =>
    startTransition(async () => {
      try {
        const result = await call()
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        if (done) toast.success(done)
        after?.()
      } catch {
        toast.error('Could not reach the server. Try again.')
      }
    })
  return [pending, act] as const
}
