'use client'

import { useMemo, useState } from 'react'

import { Trash2Icon, UserPlusIcon } from '@/components/icons'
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

import { personName } from '../../format'
import { dataUrl, personFaceSrc } from '../../href'
import type { People } from '../../types'
import { useData } from '../use-data'
import { rowClass } from './album-dialog'

export type Who = { personId: string } | { newName: string }

/** Asks who a face is: someone Immich knows, or a new person. */
export function PersonDialog({
  open,
  onOpenChange,
  title,
  description,
  without = [],
  allowNew = true,
  pending,
  onPick,
  onRemove,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  /** People who are not a choice, such as the one it is now. */
  without?: string[]
  allowNew?: boolean
  pending: boolean
  onPick: (who: Who) => void
  /** Offers to take the face off the photo. */
  onRemove?: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Choice without={without} allowNew={allowNew} pending={pending} onPick={onPick} />
        {onRemove && (
          <DialogFooter>
            <Button variant="destructive" disabled={pending} onClick={onRemove}>
              <Trash2Icon /> Not a face
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

function Choice({
  without,
  allowNew,
  pending,
  onPick,
}: {
  without: string[]
  allowNew: boolean
  pending: boolean
  onPick: (who: Who) => void
}) {
  const { data, error } = useData<People>(dataUrl('people'))
  const [text, setText] = useState('')
  const wanted = text.trim()
  const prompt = allowNew ? 'Find a person, or name a new one' : 'Find a person'
  const people = useMemo(
    () =>
      (data?.people ?? [])
        .filter(
          (person) =>
            !without.includes(person.id) &&
            (person.name ?? '').toLowerCase().includes(wanted.toLowerCase()),
        )
        // People with a name first; the others can only be told by their picture.
        .sort((a, b) => Number(Boolean(b.name)) - Number(Boolean(a.name)))
        .slice(0, 100),
    [data, wanted, without],
  )
  return (
    <div className="grid min-w-0 gap-3">
      <SearchField
        aria-label={prompt}
        placeholder={prompt}
        value={text}
        maxLength={200}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="-mx-2 grid max-h-[40dvh] content-start gap-0.5 overflow-y-auto overscroll-contain">
        {wanted && allowNew && (
          <button
            type="button"
            className={rowClass}
            disabled={pending}
            onClick={() => onPick({ newName: wanted })}
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <UserPlusIcon className="size-5" />
            </span>
            <span className="min-w-0 truncate">New person “{wanted}”</span>
          </button>
        )}
        {error && <p className="px-2 py-4 text-destructive">{error}</p>}
        {people.map((person) => (
          <button
            key={person.id}
            type="button"
            className={rowClass}
            disabled={pending}
            onClick={() => onPick({ personId: person.id })}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
            <img
              src={personFaceSrc(person.id, person.updatedAt)}
              alt=""
              loading="lazy"
              className="size-11 shrink-0 rounded-full bg-muted object-cover"
            />
            <span className="min-w-0 truncate">{personName(person.name)}</span>
          </button>
        ))}
        {data && people.length === 0 && !(wanted && allowNew) && (
          <p className="px-2 py-4 text-muted-foreground">
            {allowNew ? 'Nobody yet. Type a name.' : 'Nobody found.'}
          </p>
        )}
      </div>
    </div>
  )
}
