'use client'

import { useId, useState } from 'react'

import { PenSquareIcon, PlusIcon, Trash2Icon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { ColourPicker } from '@/components/ui/colour-picker'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

import { createTagAction, deleteTagAction, updateTagAction } from '../actions/library'
import { IMMICH_PATH } from '../href'
import type { Tag } from '../types'
import { Confirm } from './confirm'
import { useImmichRouter } from './link'
import { useAct } from './use-act'

const FIRST_COLOUR = '#3b82f6'

/** Makes a tag, inside `parent` when given. */
export function NewTag({ parent }: { parent?: Tag }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button
        variant={parent ? 'ghost' : 'default'}
        size={parent ? 'icon' : 'default'}
        aria-label={parent ? `New tag in ${parent.value}` : undefined}
        title={parent ? `New tag in ${parent.value}` : undefined}
        onClick={() => setOpen(true)}
      >
        <PlusIcon /> {!parent && 'New tag'}
      </Button>
      <TagForm
        open={open}
        onOpenChange={setOpen}
        title={parent ? `New tag in ${parent.value}` : 'New tag'}
        save={({ name, color }) =>
          createTagAction({ name, color: color ?? undefined, parentId: parent?.id })
        }
        done="Tag created"
      />
    </>
  )
}

/** Rename, colour and delete. `leave`: the page is about this tag, so go back to the list after deleting. */
export function TagActions({
  tag,
  inside,
  leave = false,
}: {
  tag: Tag
  inside: number
  leave?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [pending, act] = useAct()
  const router = useImmichRouter()
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Edit ${tag.value}`}
        onClick={() => setEditing(true)}
      >
        <PenSquareIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Delete ${tag.value}`}
        disabled={pending}
        onClick={() => setAsking(true)}
      >
        <Trash2Icon />
      </Button>
      <TagForm
        open={editing}
        onOpenChange={setEditing}
        title="Edit tag"
        tag={tag}
        save={({ name, color }) => updateTagAction({ id: tag.id, name, color })}
        done="Tag saved"
      />
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`Delete the tag “${tag.value}”?`}
        description={
          (inside > 0
            ? `The ${inside === 1 ? 'tag' : `${inside} tags`} inside it ${inside === 1 ? 'is' : 'are'} deleted too. `
            : '') + 'It is taken off all photos. The photos stay.'
        }
        action="Delete tag"
        onConfirm={() =>
          act(
            () => deleteTagAction(tag.id),
            'Tag deleted',
            () => {
              if (leave) router.push(`${IMMICH_PATH}/tags`)
            },
          )
        }
      />
    </>
  )
}

type Values = { name: string; color: string | null }

function TagForm({
  open,
  onOpenChange,
  title,
  tag,
  save,
  done,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  tag?: Tag
  save: (values: Values) => Promise<{ ok: true } | { ok: false; error: string }>
  done: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Tags can hold other tags, like folders.</DialogDescription>
        </DialogHeader>
        <Fields tag={tag} save={save} done={done} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Fields({
  tag,
  save,
  done,
  onDone,
}: {
  tag?: Tag
  save: (values: Values) => Promise<{ ok: true } | { ok: false; error: string }>
  done: string
  onDone: () => void
}) {
  const id = useId()
  const [name, setName] = useState(tag?.name ?? '')
  const [color, setColor] = useState(tag?.color ?? null)
  const [pending, act] = useAct()
  return (
    <form
      className="grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        act(() => save({ name, color }), done, onDone)
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={100}
          required
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${id}-colour`}>Own colour</Label>
        <Switch
          id={`${id}-colour`}
          checked={color !== null}
          onCheckedChange={(on) => setColor(on ? (tag?.color ?? FIRST_COLOUR) : null)}
        />
      </div>
      {color && <ColourPicker value={color} onChange={setColor} />}
      <DialogFooter>
        <Button type="submit" disabled={pending || !name.trim()}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  )
}
