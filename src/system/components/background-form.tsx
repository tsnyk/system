'use client'

import { useRouter } from 'next/navigation'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type PointerEvent,
} from 'react'
import { toast } from 'sonner'

import { ImagePlusIcon, MonitorIcon, RotateCcwIcon, SmartphoneIcon } from '@/components/icons'
import { BackgroundPreview } from '@/components/shell/custom-background'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import { saveBackgroundAction } from '../actions'
import {
  BACKGROUND_DEFAULTS,
  backgroundSrc,
  MAX_BACKGROUND_IMAGE_MB,
  MAX_BACKGROUND_VIDEO_MB,
  MAX_BLUR,
  MAX_DIM,
  READABLE_DIM,
  type BackgroundDevice,
  type BackgroundFiles,
  type BackgroundOptions,
  type SystemBackground,
  type SystemBackgrounds,
} from '../background/settings'
import { BackgroundLibrary } from './background-library-list'
import {
  PickError,
  pickBackground,
  releaseBackground,
  sendBackground,
  type PickedBackground,
} from '../background/upload'

const ACCEPT =
  'image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/quicktime'

/** What the form shows: a new file, one that is on the server, or no picture of its own. */
type Choice =
  | { kind: 'new'; picked: PickedBackground }
  | { kind: 'stored'; files: BackgroundFiles }
  | 'default'
  | 'same'

type Saved = SystemBackgrounds[BackgroundDevice]

const choiceOf = (saved: Saved): Choice =>
  saved === 'same'
    ? 'same'
    : saved
      ? { kind: 'stored', files: { image: saved.image, small: saved.small, video: saved.video } }
      : 'default'
/** Only the options: a background also has the names of its files, which a new file replaces. */
const optionsOf = (saved: Saved): BackgroundOptions => {
  const { dim, blur, x, y } = saved === 'same' || !saved ? BACKGROUND_DEFAULTS : saved
  return { dim, blur, x, y }
}

/**
 * The backgrounds behind the signed-in pages, for computers and for phones. They have forms of their
 * own: a video takes a while to send, and the name or the colour should not wait for it.
 */
export function BackgroundForm({
  backgrounds,
  library,
  problem,
}: {
  backgrounds: SystemBackgrounds
  /** Everything that was saved before, newest first */
  library: SystemBackground[]
  /** What is wrong with the folder on the server */
  problem: string | null
}) {
  const { computer, phone } = backgrounds
  return (
    <Card>
      <CardHeader>
        <CardTitle>Background</CardTitle>
      </CardHeader>
      <Tabs defaultValue="computer" className="gap-(--card-spacing)">
        <CardContent className="grid gap-3">
          <TabsList aria-label="Device">
            <TabsTrigger value="computer">
              <MonitorIcon /> Computer
            </TabsTrigger>
            <TabsTrigger value="phone">
              <SmartphoneIcon /> Phone
            </TabsTrigger>
          </TabsList>
          <FieldDescription>
            Only seen when signed in. Sign-in and public pages keep the built-in background.
          </FieldDescription>
        </CardContent>
        {/* Both stay, so changes that are not saved yet survive a look at the other one. */}
        {(['computer', 'phone'] as const).map((device) => (
          <TabsContent key={device} value={device} keepMounted>
            <DeviceForm
              device={device}
              initial={backgrounds[device]}
              computer={computer}
              library={library}
              inUse={[computer?.image, phone === 'same' ? undefined : phone?.image]}
              problem={problem}
            />
          </TabsContent>
        ))}
      </Tabs>
    </Card>
  )
}

function DeviceForm({
  device,
  initial,
  computer,
  library,
  inUse,
  problem,
}: {
  device: BackgroundDevice
  initial: Saved
  /** What phones show with "same" */
  computer: SystemBackground | null
  library: SystemBackground[]
  inUse: (string | undefined)[]
  problem: string | null
}) {
  const router = useRouter()
  const switchId = useId()
  const input = useRef<HTMLInputElement>(null)
  const upload = useRef<AbortController | null>(null)
  const [saved, setSaved] = useState(initial)
  const [options, setOptions] = useState(() => optionsOf(initial))
  const [choice, setChoice] = useChoice(() => choiceOf(initial))
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => () => upload.current?.abort(), [])

  const phone = device === 'phone'
  const same = choice === 'same'
  const own = typeof choice === 'object'
  const shown = pictureOf(same ? choiceOf(computer) : choice, phone)
  const look = same ? optionsOf(computer) : options
  const before = choiceOf(saved)
  const changed =
    typeof choice === 'object' && typeof before === 'object'
      ? fileOf(choice) !== fileOf(before) || !sameOptions(options, optionsOf(saved))
      : choice !== before
  const set = (change: Partial<BackgroundOptions>) => setOptions((now) => ({ ...now, ...change }))
  const show = (background: Saved) => {
    setChoice(choiceOf(background))
    setOptions(optionsOf(background))
    setError(null)
  }

  const choose = async (file: File | undefined) => {
    if (!file || saving || problem) return
    setError(null)
    setReading(true)
    try {
      const picked = await pickBackground(file)
      setChoice({ kind: 'new', picked })
      set({ x: 50, y: 50 })
    } catch (reason) {
      setError(reason instanceof PickError ? reason.message : 'This file cannot be read.')
    }
    setReading(false)
  }

  /** Sends new files first. What is saved changes only after that, all at once. */
  const store = async (): Promise<{ error: string } | { saved: Saved }> => {
    let background: Saved
    if (choice === 'same') background = 'same'
    else if (choice === 'default') background = null
    else if (choice.kind === 'stored') background = { ...options, ...choice.files }
    else {
      const { picked } = choice
      const { signal } = (upload.current = new AbortController())
      const { still } = picked
      const stillPart = still ? still.blob.size / (still.blob.size + picked.file.size) : 1
      setProgress(0)
      const image = await sendBackground(
        'image',
        still?.blob ?? picked.file,
        (part) => setProgress(part * stillPart),
        signal,
      )
      if (!image.ok) return { error: image.error }
      let video: string | null = null
      if (picked.kind === 'video') {
        const answer = await sendBackground(
          'video',
          picked.file,
          (part) => setProgress(stillPart + part * (1 - stillPart)),
          signal,
        )
        if (!answer.ok) return { error: answer.error }
        video = answer.files.video ?? null
      }
      background = { ...options, image: image.files.image!, small: image.files.small!, video }
    }
    const result = await saveBackgroundAction({ device, background })
    return result.ok ? { saved: background } : { error: result.error }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !changed) return
    setSaving(true)
    setError(null)
    try {
      const result = await store()
      if ('error' in result) setError(result.error)
      else {
        setSaved(result.saved)
        show(result.saved)
        toast.success('Saved.')
        router.refresh()
      }
    } catch {
      setError('Could not reach the server. Your changes are still here; try again.')
    }
    setProgress(null)
    setSaving(false)
  }

  /** The point that was clicked stays in view on every screen. */
  const focus = (event: PointerEvent<HTMLElement>) => {
    if (!own || saving || event.button !== 0) return
    const box = event.currentTarget.getBoundingClientRect()
    const at = (value: number, size: number) =>
      Math.round(Math.min(1, Math.max(0, size > 0 ? value / size : 0.5)) * 100)
    set({ x: at(event.clientX - box.left, box.width), y: at(event.clientY - box.top, box.height) })
  }

  const drop = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes('Files')) return
      event.preventDefault()
      setDragging(true)
    },
    onDragLeave: () => setDragging(false),
    onDrop: (event: DragEvent) => {
      event.preventDefault()
      setDragging(false)
      void choose(event.dataTransfer.files[0])
    },
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-(--card-spacing)">
      <CardContent className="grid gap-6">
        {phone && (
          <Field orientation="horizontal">
            <FieldLabel htmlFor={switchId}>Same as on computers</FieldLabel>
            <Switch
              id={switchId}
              checked={same}
              disabled={saving}
              // Its own one starts as a copy, which is a good start for another crop or dimming.
              onCheckedChange={(on) => show(on ? 'same' : saved === 'same' ? computer : saved)}
            />
          </Field>
        )}
        <div
          {...drop}
          role="group"
          aria-label="Background preview"
          onPointerDown={focus}
          data-device={device}
          className={cn(
            'relative isolate overflow-hidden rounded-2xl bg-background ring-1 ring-foreground/10',
            phone ? 'mx-auto aspect-9/19 w-44' : 'aspect-video',
            own && 'cursor-crosshair',
            dragging && 'ring-3 ring-primary',
          )}
        >
          {shown && (
            <BackgroundPreview
              key={shown.image}
              image={shown.image}
              video={shown.video}
              // The preview is smaller than the screen, so the blur is as well.
              options={{ ...look, blur: Math.round(look.blur / (phone ? 2 : 3)) }}
            />
          )}
          <div className="pointer-events-none absolute inset-0 flex flex-col gap-2 p-4 sm:p-5">
            <span className="type-section">{shown ? 'Page title' : 'Built-in background'}</span>
            <span className={shown ? 'text-foreground/85' : 'text-muted-foreground'}>
              {shown ? 'Text on the background' : 'A pattern in the colour of each app'}
            </span>
            {shown && (
              <span className="mt-auto w-3/5 rounded-xl bg-card p-3 text-xs ring-1 ring-foreground/8">
                Card
              </span>
            )}
          </div>
          {own && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute size-5 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]"
              style={{ left: `${options.x}%`, top: `${options.y}%` }}
            />
          )}
        </div>

        {!same && (
          <BackgroundLibrary
            backgrounds={library}
            chosen={own ? fileOf(choice) : null}
            inUse={[...inUse, before && typeof before === 'object' ? fileOf(before) : undefined]}
            disabled={saving}
            onChoose={(background) =>
              show(saved !== 'same' && saved?.image === background.image ? saved : background)
            }
            onDeleted={(image) => own && fileOf(choice) === image && show(saved)}
          />
        )}

        <div className={cn('grid gap-2', same && 'hidden')}>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            aria-label={phone ? 'Background file for phones' : 'Background file'}
            className="sr-only"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              void choose(file)
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving || reading || problem !== null}
              onClick={() => input.current?.click()}
            >
              {reading ? <Spinner /> : <ImagePlusIcon />} Upload
              <span className="sr-only">Background</span>
            </Button>
            {own && (
              <Button type="button" variant="ghost" disabled={saving} onClick={() => show(null)}>
                <RotateCcwIcon /> Use default
                <span className="sr-only">Background</span>
              </Button>
            )}
          </div>
          <FieldDescription>
            An image (up to {MAX_BACKGROUND_IMAGE_MB} MB) or an MP4 or WebM video (up to{' '}
            {MAX_BACKGROUND_VIDEO_MB} MB, played without sound). You can also drop it here.
          </FieldDescription>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem} The built-in background is used until this is fixed.
            </p>
          )}
        </div>

        {own && (
          <fieldset disabled={saving} className="grid min-w-0 animate-page gap-4 sm:grid-cols-2">
            <legend className="sr-only">Look</legend>
            <Slider
              label="Dim"
              value={options.dim}
              max={MAX_DIM}
              unit="%"
              onChange={(dim) => set({ dim })}
            />
            <Slider
              label="Blur"
              value={options.blur}
              max={MAX_BLUR}
              unit=" px"
              onChange={(blur) => set({ blur })}
            />
            <Slider
              label="Focus across"
              value={options.x}
              max={100}
              unit="%"
              onChange={(x) => set({ x })}
            />
            <Slider
              label="Focus down"
              value={options.y}
              max={100}
              unit="%"
              onChange={(y) => set({ y })}
            />
            <p className="text-sm text-muted-foreground sm:col-span-2">
              {options.dim < READABLE_DIM
                ? 'With so little dimming, text can be hard to read on some pictures.'
                : 'The focus stays in view on every screen. Click the picture to set it.'}
            </p>
          </fieldset>
        )}
      </CardContent>
      <CardFooter className="flex-wrap justify-end gap-3">
        {error && (
          <p role="alert" className="mr-auto animate-shake text-sm text-destructive">
            {error}
          </p>
        )}
        {progress !== null && (
          <div className="mr-auto flex min-w-40 flex-1 items-center gap-3">
            <Progress value={Math.round(progress * 100)} aria-label="Upload" className="flex-1" />
            <span className="text-sm text-muted-foreground tabular-nums">
              {progress < 1 ? `${Math.floor(progress * 100)}%` : 'Preparing…'}
            </span>
            <Button type="button" variant="ghost" onClick={() => upload.current?.abort()}>
              Cancel
            </Button>
          </div>
        )}
        <Button type="submit" disabled={saving || !changed}>
          {saving && <Spinner />} Save background
        </Button>
      </CardFooter>
    </form>
  )
}

/** Tells pictures apart: the address of a new file, or the name of a stored one. */
const fileOf = (choice: Exclude<Choice, string>) =>
  choice.kind === 'new' ? choice.picked.url : choice.files.image

function pictureOf(choice: Choice, phone: boolean): { image: string; video: string | null } | null {
  if (typeof choice === 'string') return null
  if (choice.kind === 'new') {
    const { url, still, kind } = choice.picked
    return { image: still?.url ?? url, video: kind === 'video' ? url : null }
  }
  const { image, small, video } = choice.files
  return { image: backgroundSrc(phone ? small : image), video: video && backgroundSrc(video) }
}

const sameOptions = (a: BackgroundOptions, b: BackgroundOptions) =>
  (['dim', 'blur', 'x', 'y'] as const).every((name) => a[name] === b[name])

/** Holds the choice, and releases the preview addresses of a new file when it is no longer needed. */
function useChoice(initial: () => Choice) {
  const [choice, setChoice] = useState(initial)
  useEffect(
    () => () => {
      if (typeof choice === 'object' && choice.kind === 'new') releaseBackground(choice.picked)
    },
    [choice],
  )
  return [choice, setChoice] as const
}

function Slider({
  label,
  value,
  max,
  unit,
  onChange,
}: {
  label: string
  value: number
  max: number
  unit: string
  onChange: (value: number) => void
}) {
  const id = useId()
  return (
    <div className="grid min-w-0">
      <div className="flex justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <span className="text-muted-foreground tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={max}
        value={value}
        aria-valuetext={`${value}${unit}`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full min-w-0 cursor-pointer rounded-full accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      />
    </div>
  )
}
