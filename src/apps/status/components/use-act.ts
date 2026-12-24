import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'

import type { StatusActionResult } from '../actions'

/** Runs a server action, says how it went, and shows the page anew. */
export function useAct() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  function act<T>(run: () => Promise<StatusActionResult<T>>, done?: string | ((data: T) => void)) {
    startTransition(async () => {
      try {
        const result = await run()
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        if (typeof done === 'string') toast.success(done)
        else done?.(result.data)
        router.refresh()
      } catch {
        toast.error('Could not reach the server. Try again.')
      }
    })
  }
  return { act, pending }
}
