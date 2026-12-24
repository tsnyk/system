'use client'

import { useState, type ReactNode } from 'react'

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
import { Spinner } from '@/components/ui/spinner'

import type { StatusActionResult } from '../actions'
import { useAct } from './use-act'

/** Asks before something is deleted. `iconLabel`: a small button with only an icon. */
export function DeleteButton({
  title,
  description,
  iconLabel,
  done,
  onDelete,
}: {
  title: string
  description: ReactNode
  iconLabel?: string
  done: string | (() => void)
  onDelete: () => Promise<StatusActionResult<true>>
}) {
  const { act, pending } = useAct()
  const [open, setOpen] = useState(false)
  return (
    <>
      {iconLabel ? (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={iconLabel}
          title={iconLabel}
          onClick={() => setOpen(true)}
        >
          <Trash2Icon />
        </Button>
      ) : (
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <Trash2Icon /> Delete
        </Button>
      )}
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button variant="destructive" onClick={() => act(onDelete, done)} disabled={pending}>
              {pending ? <Spinner /> : <Trash2Icon />} Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
