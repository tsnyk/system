'use client'

import { useId, useState } from 'react'

import { CheckIcon } from '@/components/icons'
import { SearchField } from '@/components/shell/page'
import { SuggestInput } from '@/components/suggest-input'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

import { dataUrl, personFaceSrc } from '../href'
import { withoutFilters, type Search } from '../search'
import type { Album, People, Tag } from '../types'
import { useData } from './use-data'

/** Every filter Immich has, in a panel at the side. Nothing is searched before "Show photos". */
export function SearchFilters({
  open,
  onOpenChange,
  search,
  hasText,
  people,
  albums,
  tags,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  search: Search
  /** The server reads text in photos. */
  hasText: boolean
  people: People | null
  albums: Album[] | null
  tags: Tag[] | null
  onApply: (search: Search) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0">
        <SheetHeader>
          <SheetTitle>Filters</SheetTitle>
          <SheetDescription>Photos have to match all of them.</SheetDescription>
        </SheetHeader>
        <FilterForm {...{ search, hasText, people, albums, tags, onApply }} />
      </SheetContent>
    </Sheet>
  )
}

const ANY = 'any'

function FilterForm({
  search,
  hasText,
  people,
  albums,
  tags,
  onApply,
}: Omit<Parameters<typeof SearchFilters>[0], 'open' | 'onOpenChange'>) {
  const [draft, setDraft] = useState(search)
  const set = (change: Partial<Search>) => setDraft((current) => ({ ...current, ...change }))
  const { country, state, make, model } = draft

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        onApply(draft)
      }}
    >
      <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain px-5 pb-5">
        <Picker
          label="People"
          prompt="Find a person"
          value={draft.personIds}
          onChange={(personIds) => set({ personIds })}
          items={(people?.people ?? [])
            .filter(({ name }) => name?.trim())
            .map(({ id, name, updatedAt }) => ({
              id,
              name: name!,
              picture: personFaceSrc(id, updatedAt),
            }))}
        />
        <div className="grid gap-4">
          <Suggested
            label="Country"
            type="country"
            value={country}
            onChange={(value) => set({ country: value })}
          />
          <Suggested
            label="State or region"
            type="state"
            query={{ country }}
            value={state}
            onChange={(value) => set({ state: value })}
          />
          <Suggested
            label="City"
            type="city"
            query={{ country, state }}
            value={draft.city}
            onChange={(value) => set({ city: value })}
          />
        </div>
        <div className="grid gap-4 min-[360px]:grid-cols-2">
          <Text
            label="Taken from"
            type="date"
            value={draft.takenAfter}
            onChange={(takenAfter) => set({ takenAfter })}
          />
          <Text
            label="Taken until"
            type="date"
            value={draft.takenBefore}
            onChange={(takenBefore) => set({ takenBefore })}
          />
        </div>
        <div className="grid gap-4 min-[360px]:grid-cols-2">
          <Choice
            label="Kind"
            value={draft.type}
            options={[
              ['IMAGE', 'Photos'],
              ['VIDEO', 'Videos'],
            ]}
            onChange={(type) => set({ type })}
          />
          <Choice
            label="Rating"
            value={draft.rating?.toString()}
            options={[
              ['5', '5 stars'],
              ['4', '4 stars'],
              ['3', '3 stars'],
              ['2', '2 stars'],
              ['1', '1 star'],
              ['0', 'Not rated'],
            ]}
            onChange={(value) => set({ rating: value === undefined ? undefined : Number(value) })}
          />
          <Choice
            label="Favorites"
            value={draft.isFavorite?.toString() as 'true' | 'false' | undefined}
            options={[
              ['true', 'Only favorites'],
              ['false', 'No favorites'],
            ]}
            onChange={(value) =>
              set({ isFavorite: value === undefined ? undefined : value === 'true' })
            }
          />
          <Choice
            label="Archive"
            value={draft.archive}
            options={[
              ['only', 'Only archived'],
              ['without', 'Not archived'],
            ]}
            onChange={(archive) => set({ archive })}
          />
        </div>
        <div role="group" aria-label="Only photos that are" className="flex flex-wrap gap-2">
          <Toggle
            on={draft.isNotInAlbum}
            onChange={(isNotInAlbum) => set({ isNotInAlbum })}
            label="Not in an album"
          />
          <Toggle
            on={draft.isUntagged}
            onChange={(isUntagged) => set({ isUntagged })}
            label="Without tags"
          />
          <Toggle
            on={draft.isMotion}
            onChange={(isMotion) => set({ isMotion })}
            label="Motion photos"
          />
        </div>
        <Picker
          label="Albums"
          prompt="Find an album"
          value={draft.albumIds}
          onChange={(albumIds) => set({ albumIds })}
          items={(albums ?? []).map(({ id, albumName }) => ({
            id,
            name: albumName || 'Untitled album',
          }))}
        />
        <Picker
          label="Tags"
          prompt="Find a tag"
          value={draft.tagIds}
          onChange={(tagIds) => set({ tagIds })}
          items={(tags ?? []).map(({ id, value }) => ({ id, name: value }))}
        />
        <div className="grid gap-4">
          <Suggested
            label="Camera make"
            type="camera-make"
            value={make}
            onChange={(value) => set({ make: value })}
          />
          <Suggested
            label="Camera model"
            type="camera-model"
            query={{ make }}
            value={model}
            onChange={(value) => set({ model: value })}
          />
          <Suggested
            label="Lens"
            type="camera-lens-model"
            query={{ make, model }}
            value={draft.lensModel}
            onChange={(value) => set({ lensModel: value })}
          />
        </div>
        <Text
          label="File name"
          value={draft.fileName}
          onChange={(fileName) => set({ fileName })}
          placeholder="Part of it, such as IMG_20"
        />
        <Text
          label="Description"
          value={draft.description}
          onChange={(description) => set({ description })}
        />
        {hasText && (
          <Text label="Text in the photo" value={draft.ocr} onChange={(ocr) => set({ ocr })} />
        )}
        <Choice
          label="Order"
          any="Newest first"
          value={draft.oldestFirst ? 'asc' : undefined}
          options={[['asc', 'Oldest first']]}
          onChange={(value) => set({ oldestFirst: value === 'asc' || undefined })}
        />
      </div>
      <SheetFooter className="flex-row justify-end border-t">
        <Button type="button" variant="ghost" onClick={() => setDraft(withoutFilters(draft))}>
          Clear
        </Button>
        <Button type="submit">Show photos</Button>
      </SheetFooter>
    </form>
  )
}

function Text({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
}: {
  label: string
  value: string | undefined
  onChange: (value: string | undefined) => void
  type?: 'text' | 'date'
  placeholder?: string
}) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type={type}
        maxLength={200}
        placeholder={placeholder}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || undefined)}
      />
    </Field>
  )
}

/** A text with the values that occur in the photos. */
function Suggested({
  label,
  type,
  query = {},
  value,
  onChange,
}: {
  label: string
  type: string
  query?: Record<string, string | undefined>
  value: string | undefined
  onChange: (value: string | undefined) => void
}) {
  const id = useId()
  const { data } = useData<(string | null)[]>(dataUrl('suggestions', { type, ...query }))
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SuggestInput
        id={id}
        value={value ?? ''}
        onChange={(next) => onChange(next || undefined)}
        suggestions={(data ?? []).filter((item): item is string => Boolean(item))}
      />
    </Field>
  )
}

function Choice<T extends string>({
  label,
  any = 'Any',
  value,
  options,
  onChange,
}: {
  label: string
  any?: string
  value: T | undefined
  options: [value: T, label: string][]
  onChange: (value: T | undefined) => void
}) {
  const items = [
    { value: ANY, label: any },
    ...options.map(([value, label]) => ({ value: value as string, label })),
  ]
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select
        items={items}
        value={value ?? ANY}
        onValueChange={(next) => onChange(!next || next === ANY ? undefined : (next as T))}
      >
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function Toggle({
  on = false,
  onChange,
  label,
}: {
  on?: boolean
  onChange: (on: true | undefined) => void
  label: string
}) {
  return (
    <Button
      type="button"
      variant={on ? 'default' : 'outline'}
      aria-pressed={on}
      onClick={() => onChange(on ? undefined : true)}
    >
      {on && <CheckIcon />} {label}
    </Button>
  )
}

/** Several of a list; the chosen ones stay on top. */
function Picker({
  label,
  prompt,
  items,
  value = [],
  onChange,
}: {
  label: string
  prompt: string
  items: { id: string; name: string; picture?: string }[]
  value?: string[]
  onChange: (value: string[] | undefined) => void
}) {
  const [text, setText] = useState('')
  if (items.length === 0) return null
  const words = text.trim().toLowerCase()
  const shown = items
    .filter(({ id, name }) => value.includes(id) || name.toLowerCase().includes(words))
    .sort((a, b) => Number(value.includes(b.id)) - Number(value.includes(a.id)))
    .slice(0, 60)
  return (
    <div role="group" aria-label={label} className="grid min-w-0 gap-2">
      <span className="text-sm font-medium">{label}</span>
      {items.length > 6 && (
        <SearchField
          aria-label={prompt}
          placeholder={prompt}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
        />
      )}
      <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto overscroll-contain p-0.5">
        {shown.map((item) => {
          const on = value.includes(item.id)
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = on ? value.filter((id) => id !== item.id) : [...value, item.id]
                onChange(next.length ? next : undefined)
              }}
              className={cn(
                'flex h-10 max-w-full items-center gap-2 rounded-full border px-3 text-sm transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring',
                item.picture && 'pl-1',
                on && 'border-primary bg-primary/10',
              )}
            >
              {item.picture && (
                // eslint-disable-next-line @next/next/no-img-element -- our own proxy
                <img
                  src={item.picture}
                  alt=""
                  loading="lazy"
                  className="size-8 shrink-0 rounded-full bg-muted object-cover"
                />
              )}
              <span className="truncate">{item.name}</span>
              {on && <CheckIcon className="size-4 shrink-0 text-primary" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
