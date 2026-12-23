'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { ArrowRightIcon, SparklesIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

import { applyCleanupAction, planCleanupAction } from '../actions'
import type { Cleanup } from '../cleanup'
import { FIELD_LABEL } from '../form'
import { languageName } from '../language'

const OFFLINE = 'Could not reach the server. Try again.'

/** Shows what would be corrected in the library; nothing changes before the user agrees. */
export function CleanupButton() {
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<Cleanup[]>([])
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set())
  const [busy, start] = useTransition()
  const chosen = plan.filter(({ id }) => !skipped.has(id))

  const look = () =>
    start(async () => {
      const result = await planCleanupAction().catch(() => null)
      if (!result?.ok) {
        toast.error(result?.error ?? OFFLINE)
      } else if (result.data.length === 0) {
        toast.success('Nothing to clean up.')
      } else {
        setPlan(result.data)
        setSkipped(new Set())
        setOpen(true)
      }
    })

  const apply = () =>
    start(async () => {
      const result = await applyCleanupAction(chosen.map(({ id }) => id)).catch(() => null)
      if (!result?.ok) {
        toast.error(result?.error ?? OFFLINE)
        return
      }
      setOpen(false)
      toast.success(`${result.data} ${result.data === 1 ? 'book' : 'books'} cleaned up.`)
    })

  const toggle = (id: number, on: boolean) => {
    const next = new Set(skipped)
    if (on) next.delete(id)
    else next.add(id)
    setSkipped(next)
  }

  return (
    <>
      <Button variant="outline" onClick={look} disabled={busy}>
        {busy && !open ? <Spinner /> : <SparklesIcon />} Clean up
      </Button>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Clean up {plan.length === 1 ? '1 book' : `${plan.length} books`}?
            </DialogTitle>
            <DialogDescription>Untick a book to leave it as it is.</DialogDescription>
          </DialogHeader>
          <ul className="grid max-h-[50vh] gap-4 overflow-y-auto overscroll-contain text-sm">
            {plan.map(({ id, title, changes }) => (
              <li key={id} className="flex gap-3">
                <Checkbox
                  aria-label={title}
                  className="mt-0.5"
                  checked={!skipped.has(id)}
                  onCheckedChange={(on) => toggle(id, on)}
                />
                <div className="grid min-w-0 gap-2">
                  {!changes.some(({ field }) => field === 'title') && (
                    <p className="font-medium wrap-anywhere">{title}</p>
                  )}
                  <dl className="grid gap-2">
                    {changes.map(({ field, from, to }) => (
                      <div key={field} className="wrap-anywhere">
                        <dt className="text-xs text-muted-foreground">{FIELD_LABEL[field]}</dt>
                        <dd>
                          {from && (
                            <span className="text-muted-foreground line-through">{from}</span>
                          )}{' '}
                          <ArrowRightIcon aria-label="becomes" className="inline size-3.5" />{' '}
                          {field === 'language' ? languageName(to) : to}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={busy || chosen.length === 0} onClick={apply}>
              {busy && <Spinner />} Clean up
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
