'use client'

import { useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

import { ProblemText, type Problem } from './form-parts'

/**
 * A button and the form it opens. `children` are mounted anew each time, so their state starts
 * fresh; `onSave` answers with an error, or null once it is saved.
 */
export function EditDialog({
  title,
  trigger,
  children,
  onOpen,
  onSave,
}: {
  title: string
  trigger: (open: () => void) => ReactNode
  children: ReactNode
  onOpen: () => void
  onSave: () => Promise<string | null>
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)

  const save = async () => {
    if (busy) return
    setProblem(null)
    setBusy(true)
    const message = await onSave()
    setBusy(false)
    if (message === null) setOpen(false)
    else setProblem({ at: Date.now(), message })
  }

  return (
    <>
      {trigger(() => {
        onOpen()
        setProblem(null)
        setOpen(true)
      })}
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="max-h-[calc(100dvh-2rem-var(--safe-top)-var(--safe-bottom))] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="pr-8 wrap-anywhere">{title}</DialogTitle>
          </DialogHeader>
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void save()
            }}
          >
            <div className="grid gap-4" inert={busy}>
              {children}
            </div>
            <ProblemText problem={problem} />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy && <Spinner />} Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
