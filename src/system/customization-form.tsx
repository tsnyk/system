'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'

import { ImagePlusIcon, RotateCcwIcon } from '@/components/icons'
import { SYSTEM_NAME, SystemIcon } from '@/components/system-brand'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

import { saveBrandingAction } from './actions'
import type { SystemBranding } from './branding'
import { MAX_NAME_LENGTH } from './limits'

/** What the user picked: a new file, the built-in image, or nothing yet. */
type Pick = { file: File; url: string } | 'default' | null

export function CustomizationForm({ branding }: { branding: SystemBranding }) {
  const router = useRouter()
  const savedName = branding.hasName ? branding.name : ''
  const [name, setName] = useState(savedName)
  const [icon, setIcon] = usePick()
  const [favicon, setFavicon] = usePick()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // An own favicon has its own address; otherwise the icon is used for both.
  const ownFavicon = branding.faviconUrl !== branding.iconUrl ? branding.faviconUrl : null
  const shown = (pick: Pick, saved: string | null) =>
    pick === 'default' ? null : (pick?.url ?? saved)
  const iconUrl = shown(icon, branding.iconUrl)
  const faviconUrl = shown(favicon, ownFavicon)
  const changed = name.trim() !== savedName || icon !== null || favicon !== null

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setError(null)
    const form = new FormData()
    form.set('name', name)
    for (const [field, pick] of [
      ['icon', icon],
      ['favicon', favicon],
    ] as const) {
      if (pick) form.set(field, pick === 'default' ? 'default' : pick.file)
    }
    try {
      const result = await saveBrandingAction(form)
      if (result.ok) {
        setIcon(null)
        setFavicon(null)
        toast.success('Saved.')
        router.refresh()
      } else {
        setError(result.error)
      }
    } catch {
      setError('Could not reach the server. Your changes are still here; try again.')
    }
    setSaving(false)
  }

  return (
    <form onSubmit={save}>
      <Card>
        <CardHeader>
          <CardTitle>Name and icons</CardTitle>
          <CardDescription>
            Shown in the sidebar, on the sign-in page, on the public page and in browser tabs.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          <div
            aria-label="Preview"
            role="group"
            className="grid gap-4 rounded-xl bg-sidebar p-4 ring-1 ring-foreground/10 sm:grid-cols-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <SystemIcon key={iconUrl} src={iconUrl} className="animate-pop" />
              <span className="truncate text-sm font-semibold">{name.trim() || SYSTEM_NAME}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-background px-3 py-1.5">
              <Favicon src={faviconUrl ?? iconUrl} />
              <span className="truncate text-xs">Books · {name.trim() || SYSTEM_NAME}</span>
            </div>
          </div>

          <Field>
            <FieldLabel htmlFor="system-name">Name</FieldLabel>
            <Input
              id="system-name"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              placeholder={SYSTEM_NAME}
              onChange={(event) => setName(event.target.value)}
            />
            <FieldDescription>Empty means “{SYSTEM_NAME}”.</FieldDescription>
          </Field>
          <ImageField
            id="system-icon"
            label="App icon"
            description="Also used when you add the system to your phone’s home screen. Square, at least 512 pixels."
            preview={<SystemIcon key={iconUrl} src={iconUrl} className="size-10 animate-pop" />}
            isDefault={!iconUrl}
            onPick={setIcon}
          />
          <ImageField
            id="system-favicon"
            label="Favicon"
            description="The small picture in browser tabs. Without one, the app icon is used."
            preview={<Favicon key={faviconUrl ?? iconUrl} src={faviconUrl ?? iconUrl} large />}
            isDefault={!faviconUrl}
            onPick={setFavicon}
          />
        </CardContent>
        <CardFooter className="flex-wrap justify-end gap-3">
          {error && (
            <p role="alert" className="mr-auto animate-shake text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={saving || !changed}>
            {saving && <Spinner />} Save changes
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

/** Holds a picked file with a preview address, which is released when it is no longer needed. */
function usePick() {
  const [pick, setPick] = useState<Pick>(null)
  const url = pick && pick !== 'default' ? pick.url : null
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  const choose = (next: File | 'default' | null) =>
    setPick(next instanceof File ? { file: next, url: URL.createObjectURL(next) } : next)
  return [pick, choose] as const
}

function Favicon({ src, large }: { src: string | null; large?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- small, and may be a local preview
    <img
      src={src ?? '/favicon.svg'}
      alt=""
      className={large ? 'size-10 animate-pop object-contain' : 'size-4 object-contain'}
    />
  )
}

function ImageField({
  id,
  label,
  description,
  preview,
  isDefault,
  onPick,
}: {
  id: string
  label: string
  description: string
  preview: ReactNode
  isDefault: boolean
  onPick: (value: File | 'default') => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-4">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-muted ring-1 ring-foreground/10">
          {preview}
        </span>
        <input
          ref={input}
          id={id}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0]
            // The same file can be picked again after "Use default".
            event.target.value = ''
            if (file) onPick(file)
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => input.current?.click()}>
            <ImagePlusIcon /> {isDefault ? 'Choose' : 'Replace'}
            <span className="sr-only">{label}</span>
          </Button>
          {!isDefault && (
            <Button
              type="button"
              variant="ghost"
              className="animate-pop"
              onClick={() => onPick('default')}
            >
              <RotateCcwIcon /> Use default
              <span className="sr-only">{label}</span>
            </Button>
          )}
        </div>
      </div>
      <FieldDescription>{description}</FieldDescription>
    </Field>
  )
}
