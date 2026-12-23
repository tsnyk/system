'use client'

import { useId, useRef, useState } from 'react'

import { CheckIcon, ImagePlusIcon, Trash2Icon } from '@/components/icons'
import { FormSection } from '@/components/shell/page'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

import {
  removeProfilePictureAction,
  updateProfileAction,
  uploadProfilePictureAction,
} from '../../actions/account'
import { formatBytes } from '../../format'
import { userPictureSrc } from '../../href'
import type { ImmichUser } from '../../types'
import { userName } from '../panel'
import { useAct } from '../use-act'

/** The names Immich gives its avatar colours, and how they look here. */
const COLOURS: Record<string, string> = {
  primary: 'bg-indigo-600',
  pink: 'bg-pink-400',
  red: 'bg-red-500',
  yellow: 'bg-yellow-500',
  blue: 'bg-blue-500',
  green: 'bg-green-600',
  purple: 'bg-purple-600',
  orange: 'bg-orange-600',
  gray: 'bg-gray-600',
  amber: 'bg-amber-600',
}

export function ProfileSection({ user }: { user: ImmichUser }) {
  const uid = useId()
  const file = useRef<HTMLInputElement>(null)
  const saved = {
    name: user.name ?? '',
    email: user.email,
    avatarColor: user.avatarColor ?? 'primary',
  }
  const [value, setValue] = useState(saved)
  const [pending, act] = useAct()
  const changed = Object.entries(saved).some(
    ([name, old]) => value[name as keyof typeof value] !== old,
  )

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        act(() => updateProfileAction(value), 'Profile saved')
      }}
    >
      <FormSection
        title="Profile"
        description="How others on this Immich see you."
        footer={
          <Button type="submit" disabled={pending || !changed}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-4">
          <Avatar className="size-16">
            {user.profileImagePath && (
              <AvatarImage src={userPictureSrc(user.id, user.profileChangedAt)} alt="" />
            )}
            <AvatarFallback className={cn('text-xl text-white', COLOURS[value.avatarColor])}>
              {userName(user).charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => file.current?.click()}
            >
              <ImagePlusIcon /> {user.profileImagePath ? 'Change picture' : 'Add a picture'}
            </Button>
            {user.profileImagePath && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => act(removeProfilePictureAction, 'Picture removed')}
              >
                <Trash2Icon /> Remove
              </Button>
            )}
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            className="sr-only"
            tabIndex={-1}
            aria-label="Profile picture"
            onChange={(event) => {
              const picture = event.target.files?.[0]
              event.target.value = ''
              if (!picture) return
              const form = new FormData()
              form.set('file', picture)
              act(() => uploadProfilePictureAction(form), 'Picture changed')
            }}
          />
        </div>
        <Field>
          <FieldLabel htmlFor={`${uid}-name`}>Name</FieldLabel>
          <Input
            id={`${uid}-name`}
            required
            maxLength={200}
            autoComplete="name"
            value={value.name}
            onChange={(event) => setValue({ ...value, name: event.target.value })}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-email`}>Email</FieldLabel>
          <Input
            id={`${uid}-email`}
            type="email"
            required
            maxLength={300}
            autoComplete="email"
            value={value.email}
            onChange={(event) => setValue({ ...value, email: event.target.value })}
          />
          <FieldDescription>You sign in to Immich with it.</FieldDescription>
        </Field>
        <div className="grid gap-2">
          <span className="text-sm font-medium" id={`${uid}-colour`}>
            Color without a picture
          </span>
          <div role="radiogroup" aria-labelledby={`${uid}-colour`} className="flex flex-wrap gap-2">
            {Object.entries(COLOURS).map(([name, colour]) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={value.avatarColor === name}
                aria-label={name}
                onClick={() => setValue({ ...value, avatarColor: name })}
                className={cn(
                  'flex size-10 items-center justify-center rounded-full text-white outline-none focus-visible:ring-3 focus-visible:ring-ring',
                  colour,
                )}
              >
                {value.avatarColor === name && <CheckIcon className="size-5" />}
              </button>
            ))}
          </div>
        </div>
      </FormSection>
    </form>
  )
}

export function UsageSection({ user }: { user: ImmichUser }) {
  const used = user.quotaUsageInBytes ?? 0
  const quota = user.quotaSizeInBytes
  return (
    <FormSection title="Storage" description="What your photos and videos take up.">
      <p className="type-card-title">
        {formatBytes(used)}
        {quota ? ` of ${formatBytes(quota)}` : ' used, without a limit'}
      </p>
      {quota ? (
        <Progress
          value={Math.min(100, Math.round((used / quota) * 100))}
          aria-label="Your storage"
        />
      ) : null}
    </FormSection>
  )
}
