'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { CheckIcon, PlusIcon, TagIcon } from '@/components/icons'
import { SearchField } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

import { tagPhotosAction } from '../../actions/photos'
import { formatCount } from '../../format'
import { dataUrl } from '../../href'
import type { Tag } from '../../types'
import { detailsChanged } from '../events'
import { useData } from '../use-data'
import { rowClass } from './album-dialog'

/** Gives photos one or more tags. A "/" in a new name makes a tag inside another. */
export function TagDialog({
  open,
  onOpenChange,
  ids,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  ids: string[]
  onDone: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add tags</DialogTitle>
          <DialogDescription>
            To {formatCount(ids.length, 'item')}. Write travel/japan for a tag inside another.
          </DialogDescription>
        </DialogHeader>
        <TagChoice
          ids={ids}
          onDone={() => {
            onOpenChange(false)
            onDone()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function TagChoice({ ids, onDone }: { ids: string[]; onDone: () => void }) {
  const { data, error } = useData<Tag[]>(dataUrl('tags'))
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [create, setCreate] = useState<string[]>([])
  const [pending, startTransition] = useTransition()
  const wanted = text.trim().replace(/^\/+|\/+$/g, '')
  const tags = (data ?? [])
    .filter((tag) => tag.value.toLowerCase().includes(wanted.toLowerCase()))
    .sort((a, b) => a.value.localeCompare(b.value))
  const isNew =
    wanted && !create.includes(wanted) && !(data ?? []).some((tag) => tag.value === wanted)

  const save = () =>
    startTransition(async () => {
      const result = await tagPhotosAction({ ids, tagIds: [...chosen], create })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      detailsChanged(ids)
      toast.success('Tags added')
      onDone()
    })

  const row = (key: string, label: string, on: boolean, toggle: () => void) => (
    <button key={key} type="button" aria-pressed={on} className={rowClass} onClick={toggle}>
      <TagIcon className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {on && <CheckIcon className="size-5 shrink-0 text-primary" />}
    </button>
  )

  return (
    <>
      <div className="grid min-w-0 gap-3">
        <SearchField
          aria-label="Find a tag, or name a new one"
          placeholder="Find a tag, or name a new one"
          value={text}
          maxLength={200}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="-mx-2 grid max-h-[40dvh] content-start gap-0.5 overflow-y-auto overscroll-contain">
          {isNew && (
            <button
              type="button"
              className={rowClass}
              onClick={() => {
                setCreate((list) => [...list, wanted])
                setText('')
              }}
            >
              <PlusIcon className="size-5 shrink-0 text-primary" />
              <span className="min-w-0 truncate">New tag “{wanted}”</span>
            </button>
          )}
          {error && <p className="px-2 py-4 text-destructive">{error}</p>}
          {create.map((name) =>
            row(`new-${name}`, name, true, () =>
              setCreate((list) => list.filter((item) => item !== name)),
            ),
          )}
          {tags.map((tag) =>
            row(tag.id, tag.value, chosen.has(tag.id), () =>
              setChosen((current) => {
                const next = new Set(current)
                if (!next.delete(tag.id)) next.add(tag.id)
                return next
              }),
            ),
          )}
          {data?.length === 0 && !wanted && create.length === 0 && (
            <p className="px-2 py-4 text-muted-foreground">No tags yet. Type a name to make one.</p>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button disabled={pending || chosen.size + create.length === 0} onClick={save}>
          {pending ? 'Adding…' : 'Add tags'}
        </Button>
      </DialogFooter>
    </>
  )
}
