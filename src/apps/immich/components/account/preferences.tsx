'use client'

import { useId, useState } from 'react'

import { FormSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import { updatePreferencesAction } from '../../actions/account'
import type { Preferences } from '../../types'
import { useAct } from '../use-act'

const GIB = 1024 ** 3
const FEATURES = [
  { name: 'memories', title: 'Memories', text: 'Photos of this day in other years.' },
  { name: 'people', title: 'People', text: 'Faces, and who they are.' },
  { name: 'folders', title: 'Folders', text: 'Photos by the folder they lie in.' },
  { name: 'tags', title: 'Tags', text: 'Your own words on photos.' },
  { name: 'sharedLinks', title: 'Shared links', text: 'Links for people without an account.' },
] as const
const ORDERS = [
  { value: 'desc', label: 'Newest first' },
  { value: 'asc', label: 'Oldest first' },
]

/** Switches are saved at once; numbers with their button. */
export function PreferencesSections({
  preferences,
  email,
}: {
  preferences: Preferences
  /** The server can send email. */
  email: boolean
}) {
  const uid = useId()
  const [pending, act] = useAct()
  const save = (change: object, done = 'Saved') => act(() => updatePreferencesAction(change), done)
  const mail = preferences.emailNotifications

  return (
    <>
      <FormSection title="Features" description="The same for the Immich apps and website.">
        {FEATURES.map(({ name, title, text }) => {
          const value = preferences[name]
          return (
            <div key={name} className="grid gap-1">
              <Toggle
                label={title}
                text={text}
                on={value.enabled}
                pending={pending}
                onChange={(enabled) => save({ [name]: { enabled } })}
              />
              {value.enabled && (
                <Toggle
                  label="In the menu of Immich’s own website"
                  small
                  on={value.sidebarWeb}
                  pending={pending}
                  onChange={(sidebarWeb) => save({ [name]: { sidebarWeb } })}
                />
              )}
            </div>
          )
        })}
        <Toggle
          label="Star rating"
          text="One to five stars on every photo."
          on={preferences.ratings.enabled}
          pending={pending}
          onChange={(enabled) => save({ ratings: { enabled } })}
        />
      </FormSection>

      <FormSection title="Details">
        <Field>
          <FieldLabel>New albums show</FieldLabel>
          <Select
            items={ORDERS}
            value={preferences.albums.defaultAssetOrder}
            onValueChange={(order) => order && save({ albums: { defaultAssetOrder: order } })}
          >
            <SelectTrigger aria-label="Order in new albums" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ORDERS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <NumberField
          id={`${uid}-memory`}
          label="Seconds for each memory"
          value={preferences.memories.duration}
          min={1}
          max={60}
          pending={pending}
          onSave={(duration) => save({ memories: { duration } })}
        />
        {preferences.people.minimumFaces !== undefined && (
          <NumberField
            id={`${uid}-faces`}
            label="Photos before someone counts as a person"
            text="People with a name are always listed."
            value={preferences.people.minimumFaces}
            min={1}
            max={1000}
            pending={pending}
            onSave={(minimumFaces) => save({ people: { minimumFaces } })}
          />
        )}
        <NumberField
          id={`${uid}-zip`}
          label="Largest ZIP file, in GB"
          text="Larger downloads come as several files."
          value={Math.max(1, Math.round(preferences.download.archiveSize / GIB))}
          min={1}
          max={1024}
          pending={pending}
          onSave={(size) => save({ download: { archiveSize: size * GIB } })}
        />
        <Toggle
          label="Videos of motion photos in downloads"
          on={preferences.download.includeEmbeddedVideos}
          pending={pending}
          onChange={(includeEmbeddedVideos) => save({ download: { includeEmbeddedVideos } })}
        />
      </FormSection>

      {email && (
        <FormSection title="Email from Immich">
          <Toggle
            label="Send me emails"
            on={mail.enabled}
            pending={pending}
            onChange={(enabled) => save({ emailNotifications: { enabled } })}
          />
          {mail.enabled && (
            <>
              <Toggle
                label="When someone shares an album with me"
                on={mail.albumInvite}
                pending={pending}
                onChange={(albumInvite) => save({ emailNotifications: { albumInvite } })}
              />
              <Toggle
                label="When there are new photos in a shared album"
                on={mail.albumUpdate}
                pending={pending}
                onChange={(albumUpdate) => save({ emailNotifications: { albumUpdate } })}
              />
            </>
          )}
        </FormSection>
      )}
    </>
  )
}

function Toggle({
  label,
  text,
  on,
  small = false,
  pending,
  onChange,
}: {
  label: string
  text?: string
  on: boolean
  small?: boolean
  pending: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center justify-between gap-4">
      <span className="grid min-w-0">
        <span className={small ? 'text-sm text-muted-foreground' : 'font-medium'}>{label}</span>
        {text && <span className="text-sm text-muted-foreground">{text}</span>}
      </span>
      <Switch checked={on} disabled={pending} onCheckedChange={onChange} />
    </label>
  )
}

function NumberField({
  id,
  label,
  text,
  value,
  min,
  max,
  pending,
  onSave,
}: {
  id: string
  label: string
  text?: string
  value: number
  min: number
  max: number
  pending: boolean
  onSave: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  const number = Number(draft)
  const valid = draft !== '' && Number.isInteger(number) && number >= min && number <= max
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={draft}
          aria-invalid={!valid}
          onChange={(event) => setDraft(event.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          disabled={pending || !valid || number === value}
          onClick={() => onSave(number)}
        >
          Save
        </Button>
      </div>
      {text && <FieldDescription>{text}</FieldDescription>}
    </Field>
  )
}
