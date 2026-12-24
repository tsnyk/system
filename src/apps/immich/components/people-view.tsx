'use client'

import { useMemo, useState } from 'react'

import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  HeartIcon,
  MergeIcon,
  UsersIcon,
  XIcon,
} from '@/components/icons'
import { CardGrid, EmptyState, PageSection, SearchField } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import { setPeopleHiddenAction, updatePersonAction } from '../actions/people'
import { formatCount, personName } from '../format'
import { personFaceSrc, personHref } from '../href'
import type { Person } from '../types'
import { MergeDialog } from './dialogs/merge-dialog'
import Link from './link'
import { useAct } from './use-act'

/** So many people without a name are shown at first; there can be hundreds. */
const UNNAMED_AT_FIRST = 12

export const isNamed = (person: Pick<Person, 'name'>) => Boolean(person.name?.trim())

/** Favorites first; otherwise Immich's order, which is by number of photos. */
export function sortPeople(people: Person[]): Person[] {
  return [...people].sort((a, b) => Number(b.isFavorite ?? false) - Number(a.isFavorite ?? false))
}

/** Someone else who already has this name. */
export function sameName(people: Person[], id: string, name: string): Person | undefined {
  const wanted = name.trim().toLowerCase()
  return people.find((person) => person.id !== id && person.name?.trim().toLowerCase() === wanted)
}

export function PeopleView({ people, hidden }: { people: Person[]; hidden: boolean }) {
  const [text, setText] = useState('')
  const [choosing, setChoosing] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [merging, setMerging] = useState<Person[] | null>(null)
  const [allUnnamed, setAllUnnamed] = useState(false)
  const [pending, act] = useAct()

  const words = text.trim().toLowerCase()
  const { named, unnamed } = useMemo(() => {
    const sorted = sortPeople(people)
    return {
      named: sorted.filter(
        (person) => isNamed(person) && person.name!.toLowerCase().includes(words),
      ),
      // Nobody can be found by a name they do not have.
      unnamed: words ? [] : sorted.filter((person) => !isNamed(person)),
    }
  }, [people, words])
  const shownUnnamed = allUnnamed ? unnamed : unnamed.slice(0, UNNAMED_AT_FIRST)
  const chosen = people.filter((person) => selected.has(person.id))

  const stop = () => {
    setChoosing(false)
    setSelected(new Set())
  }
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const card = (person: Person) => (
    <li key={person.id} className="min-w-0 animate-item">
      <PersonCard
        person={person}
        choosing={choosing}
        selected={selected.has(person.id)}
        onToggle={() => toggle(person.id)}
        onSameName={(name) => {
          const other = sameName(people, person.id, name)
          if (other) setMerging([other, person])
          return other !== undefined
        }}
      />
    </li>
  )

  return (
    <>
      <div className="flex items-center gap-2">
        <SearchField
          className="min-w-0 flex-1 sm:max-w-sm"
          aria-label="Find a person"
          placeholder="Find a person"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Button variant="outline" onClick={() => (choosing ? stop() : setChoosing(true))}>
          {choosing ? <XIcon /> : <CheckIcon />} {choosing ? 'Cancel' : 'Choose'}
        </Button>
      </div>

      {unnamed.length > 0 && (
        <PageSection
          title="No name yet"
          description="Type a name to find this person later."
          actions={
            unnamed.length > UNNAMED_AT_FIRST && (
              <Button variant="ghost" onClick={() => setAllUnnamed(!allUnnamed)}>
                {allUnnamed ? 'Show fewer' : `Show all ${unnamed.length.toLocaleString('en')}`}
              </Button>
            )
          }
        >
          <CardGrid list min="xs">
            {shownUnnamed.map(card)}
          </CardGrid>
        </PageSection>
      )}
      {named.length > 0 && (
        <PageSection title={unnamed.length > 0 ? 'With a name' : undefined}>
          <CardGrid list min="xs">
            {named.map(card)}
          </CardGrid>
        </PageSection>
      )}
      {words && named.length === 0 && (
        <EmptyState
          icon={<UsersIcon />}
          title="Nobody with this name"
          description="Try fewer letters."
        />
      )}

      {choosing && (
        <div
          role="toolbar"
          aria-label="Selected people"
          className="glass fixed right-[calc(0.5rem+var(--safe-right))] bottom-[calc(max(0.75rem,var(--safe-bottom))+var(--bar-bottom,0rem))] left-[calc(0.5rem+var(--safe-left))] z-40 mx-auto flex max-w-fit items-center gap-1 rounded-full p-1.5 pl-4"
        >
          <span className="pr-1 text-sm font-medium whitespace-nowrap" aria-live="polite">
            {selected.size} <span className="max-sm:sr-only">selected</span>
          </span>
          <Button
            variant="ghost"
            disabled={pending || selected.size < 2}
            onClick={() => setMerging(chosen)}
          >
            <MergeIcon /> Merge
          </Button>
          <Button
            variant="ghost"
            disabled={pending || selected.size === 0}
            onClick={() =>
              act(
                () =>
                  setPeopleHiddenAction({
                    people: chosen.map(({ id }) => ({ id, isHidden: !hidden })),
                  }),
                `${formatCount(chosen.length, 'person', 'people')} ${hidden ? 'shown again' : 'hidden'}`,
                stop,
              )
            }
          >
            {hidden ? <EyeIcon /> : <EyeOffIcon />} {hidden ? 'Show' : 'Hide'}
          </Button>
          <Button variant="ghost" size="icon" aria-label="Stop choosing" onClick={stop}>
            <XIcon />
          </Button>
        </div>
      )}
      {merging && <MergeDialog people={merging} onClose={() => setMerging(null)} onDone={stop} />}
    </>
  )
}

function PersonCard({
  person,
  choosing,
  selected,
  onToggle,
  onSameName,
}: {
  person: Person
  choosing: boolean
  selected: boolean
  onToggle: () => void
  /** Offers to merge when someone else has this name; true when it did. */
  onSameName: (name: string) => boolean
}) {
  const named = isNamed(person)
  const face = (
    // eslint-disable-next-line @next/next/no-img-element -- our own proxy
    <img
      src={personFaceSrc(person.id, person.updatedAt)}
      alt=""
      loading="lazy"
      className="mx-auto aspect-square w-full max-w-28 rounded-full bg-muted object-cover"
    />
  )
  const name = (
    <span className="flex max-w-full items-center justify-center gap-1">
      {person.isFavorite && (
        <HeartIcon className="size-4 shrink-0 fill-current text-primary" aria-label="Favorite" />
      )}
      <span
        className={named ? 'truncate type-card-title' : 'truncate text-sm text-muted-foreground'}
      >
        {personName(person.name)}
      </span>
    </span>
  )
  const cardClass =
    'flex w-full flex-col gap-3 rounded-[18px] bg-card p-4 text-center ring-1 ring-foreground/8 transition-colors duration-150 dark:ring-foreground/10'
  const focus = 'outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring'

  if (choosing) {
    return (
      <button
        type="button"
        aria-pressed={selected}
        onClick={onToggle}
        className={cn(
          cardClass,
          focus,
          'relative',
          selected && 'ring-2 ring-primary dark:ring-primary',
        )}
      >
        {selected && (
          <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <CheckIcon className="size-4" />
          </span>
        )}
        {face}
        {name}
      </button>
    )
  }
  if (named) {
    return (
      <Link href={personHref(person.id)} className={cn(cardClass, focus)}>
        {face}
        {name}
      </Link>
    )
  }
  return (
    <div className={cardClass}>
      <Link
        href={personHref(person.id)}
        aria-label="Photos of this person"
        className="mx-auto w-full max-w-28 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring"
      >
        {face}
      </Link>
      <NameField person={person} onSameName={onSameName} />
    </div>
  )
}

function NameField({
  person,
  onSameName,
}: {
  person: Person
  onSameName: (name: string) => boolean
}) {
  const [name, setName] = useState('')
  const [pending, act] = useAct()
  const wanted = name.trim()
  return (
    <form
      className="flex gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        if (!wanted || onSameName(wanted)) return
        act(() => updatePersonAction({ id: person.id, change: { name: wanted } }), 'Name saved')
      }}
    >
      <Input
        aria-label="Name of this person"
        placeholder="Add a name"
        maxLength={200}
        value={name}
        disabled={pending}
        onChange={(event) => setName(event.target.value)}
        className="min-w-0 text-center"
      />
      {wanted && (
        <Button type="submit" size="icon" disabled={pending} aria-label="Save the name">
          <CheckIcon />
        </Button>
      )}
    </form>
  )
}
