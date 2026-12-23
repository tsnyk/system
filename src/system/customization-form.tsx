'use client'

import { useRouter } from 'next/navigation'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'

import { CheckIcon, ImagePlusIcon, RotateCcwIcon } from '@/components/icons'
import { accentScope, SYSTEM_ACCENT_HUE } from '@/components/shell/app-mark'
import { SYSTEM_NAME, SystemIcon } from '@/components/system-brand'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { saveBrandingAction } from './actions'
import type { SystemBranding } from './branding'
import { MAX_ACCENT_HUE, MAX_NAME_LENGTH } from './limits'

/** What the user picked: a new file, the built-in image, or nothing yet. */
type Pick = { file: File; url: string } | 'default' | null

export function CustomizationForm({ branding }: { branding: SystemBranding }) {
  const router = useRouter()
  const savedName = branding.hasName ? branding.name : ''
  const [name, setName] = useState(savedName)
  const [icon, setIcon] = usePick()
  const [favicon, setFavicon] = usePick()
  const [hue, setHue] = useState(branding.accentHue)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // An own favicon has its own address; otherwise the icon is used for both.
  const ownFavicon = branding.faviconUrl !== branding.iconUrl ? branding.faviconUrl : null
  const shown = (pick: Pick, saved: string | null) =>
    pick === 'default' ? null : (pick?.url ?? saved)
  const iconUrl = shown(icon, branding.iconUrl)
  const faviconUrl = shown(favicon, ownFavicon)
  const hueChanged = hue !== branding.accentHue
  const changed = name.trim() !== savedName || icon !== null || favicon !== null || hueChanged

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
    if (hueChanged) form.set('accentHue', hue === SYSTEM_ACCENT_HUE ? 'default' : String(hue))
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
            {...accentScope(hue)}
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
          <ColourField hue={hue} onChange={setHue} />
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

const SWATCHES = [
  { name: 'Violet', hue: SYSTEM_ACCENT_HUE },
  { name: 'Blue', hue: 255 },
  { name: 'Teal', hue: 195 },
  { name: 'Green', hue: 150 },
  { name: 'Amber', hue: 75 },
  { name: 'Orange', hue: 50 },
  { name: 'Red', hue: 25 },
  { name: 'Pink', hue: 350 },
]

/** The slider's track. Many stops, because browsers do not walk the hue circle between two. */
const HUES = `linear-gradient(to right, ${Array.from(
  { length: 13 },
  (_, step) => `oklch(0.65 0.15 ${Math.round((step * MAX_ACCENT_HUE) / 12)})`,
).join(', ')})`

function ColourField({ hue, onChange }: { hue: number; onChange: (hue: number) => void }) {
  return (
    <FieldSet className="min-w-0 gap-2">
      <FieldLegend variant="label">Colour</FieldLegend>
      <div className="grid w-fit grid-cols-4 gap-1 sm:grid-cols-8">
        {SWATCHES.map((swatch) => (
          // The label is the 44px touch target; the radio inside it brings the arrow keys.
          <label
            key={swatch.name}
            {...accentScope(swatch.hue)}
            title={swatch.name}
            className="group/swatch relative flex size-11 cursor-pointer items-center justify-center"
          >
            <input
              type="radio"
              name="system-colour"
              className="sr-only"
              aria-label={swatch.name}
              checked={hue === swatch.hue}
              onChange={() => onChange(swatch.hue)}
            />
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground ring-offset-2 ring-offset-card transition-shadow duration-150 group-has-checked/swatch:ring-2 group-has-checked/swatch:ring-foreground group-has-focus-visible/swatch:outline-3 group-has-focus-visible/swatch:outline-offset-4 group-has-focus-visible/swatch:outline-ring/50">
              {hue === swatch.hue && <CheckIcon className="size-4 animate-pop" />}
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <input
          {...accentScope(hue)}
          type="range"
          min={0}
          max={MAX_ACCENT_HUE}
          value={hue}
          aria-label="Hue"
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ ...accentScope(hue).style, '--hues': HUES } as CSSProperties}
          className={cn(
            'h-11 min-w-48 flex-1 cursor-pointer appearance-none rounded-full bg-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            // Each browser drops a rule that names the other's parts, so both are spelled out.
            '[&::-webkit-slider-runnable-track]:h-3 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:[background:var(--hues)]',
            '[&::-moz-range-track]:h-3 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:[background:var(--hues)]',
            '[&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow-md',
            '[&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:size-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-4 [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:shadow-md',
          )}
        />
        {hue !== SYSTEM_ACCENT_HUE && (
          <Button
            type="button"
            variant="ghost"
            className="animate-pop"
            onClick={() => onChange(SYSTEM_ACCENT_HUE)}
          >
            <RotateCcwIcon /> Use default
            <span className="sr-only">Colour</span>
          </Button>
        )}
      </div>
      <FieldDescription>Apps keep their own colours.</FieldDescription>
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
