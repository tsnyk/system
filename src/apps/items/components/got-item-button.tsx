'use client'

import { format } from 'date-fns'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'

import { CheckIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

import { gotItemAction } from '../actions'

/** On the page of a wish: it was bought. */
export function GotItemButton({ id }: { id: number }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const got = () =>
    startTransition(async () => {
      try {
        const result = await gotItemAction(id, format(new Date(), 'yyyy-MM-dd'))
        if (result.ok) toast.success('Moved to your collection.')
        else toast.error(result.error)
        router.refresh()
      } catch {
        toast.error('Could not reach the server. Try again.')
      }
    })

  return (
    <Button onClick={got} disabled={pending}>
      {pending ? <Spinner /> : <CheckIcon />} Got it
    </Button>
  )
}
