'use client'

import { useId, useState } from 'react'
import { toast } from 'sonner'

import {
  EyeIcon,
  EyeOffIcon,
  HeartIcon,
  MergeIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

import { deletePeopleAction, updatePersonAction } from '../actions/people'
import { personName } from '../format'
import { dataUrl, IMMICH_PATH, personHref } from '../href'
import type { People, Person } from '../types'
import { menuClass } from './collection'
import { Confirm } from './confirm'
import { MergeDialog } from './dialogs/merge-dialog'
import { PersonDialog, type Who } from './dialogs/person-dialog'
import { useImmichRouter } from './link'
import { useAct } from './use-act'
import { getJson } from './use-data'

/** What can be done with a person as a whole. Their picture is chosen in the photo viewer. */
export function PersonActions({ person }: { person: Person }) {
  const router = useImmichRouter()
  const [pending, act] = useAct()
  const [dialog, setDialog] = useState<'edit' | 'merge' | 'delete' | null>(null)
  const [merging, setMerging] = useState<Person[] | null>(null)
  const name = personName(person.name)
  const change = (value: object, done: string, after?: () => void) =>
    act(() => updatePersonAction({ id: person.id, change: value }), done, after)

  async function mergeWith(who: Who) {
    if (!('personId' in who)) return
    try {
      const { people } = await getJson<People>(dataUrl('people'))
      const other = people.find(({ id }) => id === who.personId)
      if (!other) throw new Error('This person is no longer there.')
      setDialog(null)
      setMerging([person, other])
    } catch (error) {
      toast.error((error as Error).message)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size="icon"
        aria-label="Favorite"
        aria-pressed={person.isFavorite ?? false}
        disabled={pending}
        onClick={() =>
          change(
            { isFavorite: !person.isFavorite },
            person.isFavorite ? 'Removed from favorites' : 'Added to favorites',
          )
        }
      >
        <HeartIcon className={person.isFavorite ? 'fill-current text-primary' : undefined} />
      </Button>
      <Button variant="outline" onClick={() => setDialog('edit')}>
        <PencilIcon /> {person.name?.trim() ? 'Edit' : 'Add a name'}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" aria-label="More for this person" />}
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={menuClass}>
          <DropdownMenuItem onClick={() => setDialog('merge')}>
            <MergeIcon /> Merge with someone
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              change(
                { isHidden: !person.isHidden },
                person.isHidden ? 'Shown in the people list' : 'Hidden from the people list',
              )
            }
          >
            {person.isHidden ? <EyeIcon /> : <EyeOffIcon />}
            {person.isHidden ? 'Show in the list' : 'Hide from the list'}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDialog('delete')}>
            <Trash2Icon /> Delete person
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog === 'edit'} onOpenChange={(open) => setDialog(open ? 'edit' : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Name and birthday</DialogTitle>
            <DialogDescription>With a birthday, photos show how old they were.</DialogDescription>
          </DialogHeader>
          <EditForm
            person={person}
            pending={pending}
            onSave={(value) => change(value, 'Saved', () => setDialog(null))}
          />
        </DialogContent>
      </Dialog>
      <PersonDialog
        open={dialog === 'merge'}
        onOpenChange={(open) => setDialog(open ? 'merge' : null)}
        title="Merge with someone"
        description={`Choose who is the same person as ${name}.`}
        without={[person.id]}
        allowNew={false}
        pending={pending}
        onPick={mergeWith}
      />
      {merging && (
        <MergeDialog
          people={merging}
          onClose={() => setMerging(null)}
          onDone={(kept) => kept.id !== person.id && router.replace(personHref(kept.id))}
        />
      )}
      <Confirm
        open={dialog === 'delete'}
        onOpenChange={(open) => setDialog(open ? 'delete' : null)}
        title={`Delete ${name}?`}
        description="The name, birthday and matched faces of this person are gone for good. The photos stay."
        action="Delete person"
        onConfirm={() =>
          act(
            () => deletePeopleAction([person.id]),
            'Person deleted',
            () => router.replace(`${IMMICH_PATH}/people`),
          )
        }
      />
    </>
  )
}

function EditForm({
  person,
  pending,
  onSave,
}: {
  person: Person
  pending: boolean
  onSave: (value: { name: string; birthDate: string | null }) => void
}) {
  const uid = useId()
  const [name, setName] = useState(person.name ?? '')
  const [born, setBorn] = useState(person.birthDate?.slice(0, 10) ?? '')
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onSave({ name: name.trim(), birthDate: born || null })
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${uid}-name`}>Name</FieldLabel>
        <Input
          id={`${uid}-name`}
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${uid}-born`}>Birthday</FieldLabel>
        <Input
          id={`${uid}-born`}
          type="date"
          value={born}
          onChange={(event) => setBorn(event.target.value)}
        />
      </Field>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </DialogFooter>
    </form>
  )
}
