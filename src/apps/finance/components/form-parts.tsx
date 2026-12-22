'use client'

import { useState, type ReactNode } from 'react'

import type { Choice } from '@/components/filter-toolbar'
import { Trash2Icon } from '@/components/icons'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

/** `at` tells apart two errors with the same message, so that each one shakes. */
export type Problem = { at: number; message: string }

export function ProblemText({ problem, id }: { problem: Problem | null; id?: string }) {
  if (!problem) return null
  return (
    <p
      key={problem.at}
      id={id}
      role="alert"
      className="animate-shake text-sm wrap-anywhere text-destructive"
    >
      {problem.message}
    </p>
  )
}

/** A choice from a fixed list; "" is a choice like any other. */
export function ChoiceSelect({
  id,
  label,
  choices,
  value,
  onChange,
  className,
}: {
  id?: string
  /** for screen readers, if no visible label belongs to it */
  label?: string
  choices: Choice[]
  value: string
  onChange: (value: string) => void
  className?: string
}) {
  return (
    <Select items={choices} value={value} onValueChange={(next) => next !== null && onChange(next)}>
      <SelectTrigger id={id} aria-label={label} className={cn('w-full', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Asks before something is deleted. `onConfirm` answers whether it worked. */
export function ConfirmDelete({
  title,
  description,
  action = 'Delete',
  trigger,
  onConfirm,
}: {
  title: string
  /** what is lost */
  description: ReactNode
  action?: string
  trigger: (open: () => void) => ReactNode
  onConfirm: () => Promise<boolean>
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    setBusy(true)
    const done = await onConfirm()
    setBusy(false)
    if (done) setOpen(false)
  }

  return (
    <>
      {trigger(() => setOpen(true))}
      <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={() => void confirm()}>
              {busy ? <Spinner /> : <Trash2Icon />} {action}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
