'use client'

import { useState } from 'react'

import { CheckIcon, MergeIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

import { mergePeopleAction } from '../../actions/people'
import { formatCount, personName } from '../../format'
import { personFaceSrc } from '../../href'
import type { Person } from '../../types'
import { Confirm } from '../confirm'
import { useAct } from '../use-act'
import { rowClass } from './album-dialog'

/** Makes several people one. Asks who stays, then once more, naming who is lost. */
export function MergeDialog({
  people,
  onClose,
  onDone,
}: {
  people: Person[]
  onClose: () => void
  /** Called with the person who stays. */
  onDone?: (kept: Person) => void
}) {
  // Someone with a name is the better one to keep.
  const [keep, setKeep] = useState(() => (people.find(({ name }) => name?.trim()) ?? people[0]).id)
  const [asking, setAsking] = useState(false)
  const [pending, act] = useAct()
  const kept = people.find(({ id }) => id === keep) ?? people[0]
  const lost = people.filter(({ id }) => id !== kept.id)
  const names = lost.flatMap(({ name }) => (name?.trim() ? [`“${name.trim()}”`] : []))
  const nameless = lost.length - names.length
  if (nameless) names.push(`${formatCount(nameless, 'person', 'people')} without a name`)

  return (
    <>
      <Dialog open={!asking} onOpenChange={(open) => !open && !asking && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Who stays?</DialogTitle>
            <DialogDescription>
              All photos move to this person, who keeps their name, birthday and picture.
            </DialogDescription>
          </DialogHeader>
          <div
            role="radiogroup"
            aria-label="Who stays"
            className="-mx-2 grid max-h-[45dvh] content-start gap-0.5 overflow-y-auto overscroll-contain"
          >
            {people.map((person) => (
              <button
                key={person.id}
                type="button"
                role="radio"
                aria-checked={person.id === kept.id}
                className={rowClass}
                onClick={() => setKeep(person.id)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
                <img
                  src={personFaceSrc(person.id, person.updatedAt)}
                  alt=""
                  className="size-11 shrink-0 rounded-full bg-muted object-cover"
                />
                <span className="min-w-0 flex-1 truncate">{personName(person.name)}</span>
                {person.id === kept.id && <CheckIcon className="size-5 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button disabled={pending} onClick={() => setAsking(true)}>
              <MergeIcon /> Merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Confirm
        open={asking}
        onOpenChange={(open) => !open && onClose()}
        title={`Merge into ${kept.name?.trim() ? `“${kept.name.trim()}”` : 'this person'}?`}
        description={`${names.join(', ')} will be gone; their photos go to the one who stays. This cannot be undone.`}
        action="Merge"
        onConfirm={() =>
          act(
            () => mergePeopleAction([kept.id, ...lost.map(({ id }) => id)]),
            'Merged',
            () => onDone?.(kept),
          )
        }
      />
    </>
  )
}
