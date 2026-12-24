'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'

import { CheckIcon, ImagePlusIcon, RotateCcwIcon } from '@/components/icons'
import { accentScope } from '@/components/shell/app-mark'
import { SYSTEM_NAME, SystemIcon } from '@/components/shell/system-brand'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { ColourPicker } from '@/components/ui/colour-picker'
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'

import { accentColours, accentFromHex, accentToHex, DEFAULT_ACCENT } from '../accent'
import { saveBrandingAction } from '../actions'
import type { SystemBranding } from '../branding'
import { MAX_NAME_LENGTH } from '../limits'

/** What the user picked: a new file, the built-in image, or nothing yet. */
type Pick = { file: File; url: string } | 'default' | null

const DEFAULT_COLOUR = accentToHex(DEFAULT_ACCENT)

export function CustomizationForm({ branding }: { branding: SystemBranding }) {
  const router = useRouter()
  const savedName = branding.hasName ? branding.name : ''
  const [name, setName] = useState(savedName)
  const [icon, setIcon] = usePick()
  const [favicon, setFavicon] = usePick()
  const savedColour = accentToHex(branding.accent)
  const [colour, setColour] = useState(savedColour)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // An own favicon has its own address; otherwise the icon is used for both.
  const ownFavicon = branding.faviconUrl !== branding.iconUrl ? branding.faviconUrl : null
  const shown = (pick: Pick, saved: string | null) =>
    pick === 'default' ? null : (pick?.url ?? saved)
  const iconUrl = shown(icon, branding.iconUrl)
  const faviconUrl = shown(favicon, ownFavicon)
  const colourChanged = colour !== savedColour
  // Untouched, the preview shows what is saved: that may be a hue without an exact colour.
  const accent = !colourChanged
    ? branding.accent
    : colour === DEFAULT_COLOUR
      ? DEFAULT_ACCENT
      : accentFromHex(colour)
  const changed = name.trim() !== savedName || icon !== null || favicon !== null || colourChanged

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
    if (colourChanged) form.set('accentColour', colour === DEFAULT_COLOUR ? 'default' : colour)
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
          <CardTitle>Name, icons and colour</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6">
          <div
            {...accentScope(accent)}
            aria-label="Preview"
            role="group"
            className="grid gap-4 rounded-2xl bg-muted/60 p-4 ring-1 ring-foreground/8 sm:grid-cols-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <SystemIcon key={iconUrl} src={iconUrl} className="animate-pop" />
              <span className="truncate text-sm font-semibold">{name.trim() || SYSTEM_NAME}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-lg border bg-background px-3 py-1.5">
              <Favicon src={faviconUrl ?? iconUrl} />
              <span className="truncate text-xs">Books · {name.trim() || SYSTEM_NAME}</span>
            </div>
            {/* An own icon hides the colour, so show it on what it is used for as well. */}
            <div
              aria-hidden="true"
              className="flex flex-wrap gap-2 text-xs font-medium sm:col-span-2"
            >
              <span className="rounded-full bg-primary px-3 py-1.5 text-primary-foreground">
                Button
              </span>
              <span className="rounded-lg bg-brand-soft px-3 py-1.5 text-brand-soft-foreground">
                Selected
              </span>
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
            description="Square, at least 512 pixels."
            preview={<SystemIcon key={iconUrl} src={iconUrl} className="size-10 animate-pop" />}
            isDefault={!iconUrl}
            onPick={setIcon}
          />
          <ImageField
            id="system-favicon"
            label="Favicon"
            description="Without one, the app icon is used."
            preview={<Favicon key={faviconUrl ?? iconUrl} src={faviconUrl ?? iconUrl} large />}
            isDefault={!faviconUrl}
            onPick={setFavicon}
          />
          <ColourField colour={colour} exact={accent.hex} onChange={setColour} />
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

/** Hues that look good in the theme. The first one is the built-in colour. */
const SWATCHES = [
  { name: 'Violet', hue: DEFAULT_ACCENT.hue },
  { name: 'Blue', hue: 255 },
  { name: 'Teal', hue: 195 },
  { name: 'Green', hue: 150 },
  { name: 'Amber', hue: 75 },
  { name: 'Orange', hue: 50 },
  { name: 'Red', hue: 25 },
  { name: 'Pink', hue: 350 },
].map(({ name, hue }) => ({ name, hex: accentToHex({ hue, hex: null }) }))

/**
 * Says so when buttons cannot have exactly the chosen colour. Never in both modes: a colour too
 * light for a light page is light enough for a dark one.
 */
function readabilityNote(hex: string) {
  if (accentColours(hex, 'light').fill !== hex) {
    return 'Shown darker in light mode, to stay readable.'
  }
  if (accentColours(hex, 'dark').fill !== hex) {
    return 'Shown lighter in dark mode, to stay readable.'
  }
  return null
}

function ColourField({
  colour,
  exact,
  onChange,
}: {
  colour: string
  /** null: only a hue is set, and each mode has its own shade of it */
  exact: string | null
  onChange: (hex: string) => void
}) {
  const note = exact && readabilityNote(exact)
  return (
    <FieldSet className="min-w-0 gap-2">
      <FieldLegend variant="label">Colour</FieldLegend>
      <div className="grid w-fit grid-cols-4 gap-1 sm:grid-cols-8">
        {SWATCHES.map(({ name, hex }) => (
          // The label is the 44px touch target; the radio inside it brings the arrow keys.
          <label
            key={name}
            title={name}
            className="group/swatch relative flex size-11 cursor-pointer items-center justify-center"
          >
            <input
              type="radio"
              name="system-colour"
              className="sr-only"
              aria-label={name}
              checked={colour === hex}
              onChange={() => onChange(hex)}
            />
            <span
              style={{ backgroundColor: hex }}
              className="flex size-8 items-center justify-center rounded-full text-white forced-color-adjust-none ring-offset-2 ring-offset-card transition-shadow duration-150 group-has-checked/swatch:ring-2 group-has-checked/swatch:ring-foreground group-has-focus-visible/swatch:outline-3 group-has-focus-visible/swatch:outline-offset-4 group-has-focus-visible/swatch:outline-ring/50"
            >
              {colour === hex && <CheckIcon className="size-4 animate-pop" />}
            </span>
          </label>
        ))}
      </div>
      <ColourPicker value={colour} onChange={onChange} />
      {colour !== DEFAULT_COLOUR && (
        <Button
          type="button"
          variant="ghost"
          className="animate-pop self-start"
          onClick={() => onChange(DEFAULT_COLOUR)}
        >
          <RotateCcwIcon /> Use default
          <span className="sr-only">Colour</span>
        </Button>
      )}
      {note && <FieldDescription>{note}</FieldDescription>}
      <FieldDescription>
        A custom colour is used in all apps. With the built-in violet, each app has its own colour.
      </FieldDescription>
    </FieldSet>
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
        <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-muted ring-1 ring-foreground/8">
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
