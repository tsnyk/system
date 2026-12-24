'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { RotateCcwIcon, Trash2Icon } from '@/components/icons'
import { Button } from '@/components/ui/button'

import { emptyTrashAction, restoreTrashAction } from '../actions/timeline'
import { formatCount } from '../format'
import { Confirm } from './confirm'
import { RELOAD_EVENT } from './events'

export { RELOAD_EVENT }

export function TrashActions() {
  const [pending, startTransition] = useTransition()
  const [confirming, setConfirming] = useState(false)

  const run = (action: typeof emptyTrashAction, done: string) =>
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(
        result.count !== undefined ? `${done}: ${formatCount(result.count, 'item')}` : done,
      )
      window.dispatchEvent(new Event(RELOAD_EVENT))
    })

  return (
    <>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => run(restoreTrashAction, 'Restored')}
      >
        <RotateCcwIcon /> Restore all
      </Button>
      <Button variant="destructive" disabled={pending} onClick={() => setConfirming(true)}>
        <Trash2Icon /> Empty trash
      </Button>
      <Confirm
        open={confirming}
        onOpenChange={setConfirming}
        title="Empty the trash?"
        description="Everything in the trash is removed from Immich and from its disk. This cannot be undone."
        action="Empty trash"
        onConfirm={() => run(emptyTrashAction, 'Deleted for good')}
      />
    </>
  )
}
