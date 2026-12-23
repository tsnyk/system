'use client'

import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/** Name and description of an album, new or existing. */
export function AlbumFormDialog({
  open,
  onOpenChange,
  title,
  description,
  action,
  initial = { name: '', description: '' },
  pending,
  onSave,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  action: string
  initial?: { name: string; description: string }
  pending: boolean
  onSave: (value: { name: string; description: string }) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Form initial={initial} action={action} pending={pending} onSave={onSave} />
      </DialogContent>
    </Dialog>
  )
}

function Form({
  initial,
  action,
  pending,
  onSave,
}: {
  initial: { name: string; description: string }
  action: string
  pending: boolean
  onSave: (value: { name: string; description: string }) => void
}) {
  const uid = useId()
  const [value, setValue] = useState(initial)
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(value)
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${uid}-name`}>Name</FieldLabel>
        <Input
          id={`${uid}-name`}
          required
          maxLength={200}
          value={value.name}
          onChange={(event) => setValue({ ...value, name: event.target.value })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${uid}-text`}>Description</FieldLabel>
        <Textarea
          id={`${uid}-text`}
          rows={3}
          maxLength={2000}
          value={value.description}
          onChange={(event) => setValue({ ...value, description: event.target.value })}
        />
      </Field>
      <DialogFooter>
        <Button type="submit" disabled={pending || !value.name.trim()}>
          {pending ? 'Saving…' : action}
        </Button>
      </DialogFooter>
    </form>
  )
}
