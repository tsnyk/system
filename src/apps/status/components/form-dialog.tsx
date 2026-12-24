'use client'

import { useId, useState, type ReactElement, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'

import type { StatusActionResult } from '../actions'
import { useAct } from './use-act'

export type FormResult = StatusActionResult<unknown>

/** A small form in a dialog, which closes once it is saved. */
export function FormDialog({
  title,
  description,
  trigger,
  submit,
  done,
  missing,
  onOpen,
  onSave,
  children,
}: {
  title: string
  description?: ReactNode
  trigger: ReactElement
  submit: string
  /** said when it is saved */
  done: string
  /** something that is needed is not filled in */
  missing: boolean
  /** sets the fields to what is stored now */
  onOpen: () => void
  onSave: () => Promise<FormResult>
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const { act, pending } = useAct()
  const form = useId()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpen()
        setOpen(next)
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          id={form}
          noValidate
          className="-mx-1 grid min-h-0 gap-4 overflow-y-auto overscroll-contain px-1 py-1"
          onSubmit={(event) => {
            event.preventDefault()
            if (missing || pending) return
            act(async () => {
              const result = await onSave()
              if (result.ok) setOpen(false)
              return result
            }, done)
          }}
        >
          {children}
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button type="submit" form={form} disabled={missing || pending}>
            {pending && <Spinner />} {submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
