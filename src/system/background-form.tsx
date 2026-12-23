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

import { ImagePlusIcon, RotateCcwIcon } from '@/components/icons'
import { BackgroundLayers } from '@/components/shell/custom-background'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { FieldDescription } from '@/components/ui/field'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'

import { saveBackgroundAction } from './actions'
import {
  BACKGROUND_DEFAULTS,
  backgroundSrc,
  MAX_BACKGROUND_IMAGE_MB,
  MAX_BACKGROUND_VIDEO_MB,
  MAX_BLUR,
  MAX_DIM,
  READABLE_DIM,
  type BackgroundOptions,
  type SystemBackground,
} from './background'
import {
  PickError,
  pickBackground,
  releaseBackground,
  sendBackground,
  type PickedBackground,
} from './background-upload'

const ACCEPT =
  'image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm,video/quicktime'

/**
 * The background behind the signed-in pages. It has its own form: a video takes a while to send, and
 * the name or the colour should not wait for it.
 */
export function BackgroundForm({
  background,
  problem,
}: {
  background: SystemBackground | null
  /** What is wrong with the folder on the server */
  problem: string | null
}) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const upload = useRef<AbortController | null>(null)
  // Only the options: `background` also has the names of its files, which a new file replaces.
  const { dim, blur, x, y } = background ?? BACKGROUND_DEFAULTS
  const saved: BackgroundOptions = { dim, blur, x, y }
  const [options, setOptions] = useState<BackgroundOptions>(saved)
  /** A new file, "default" for the built-in background, or null for what is saved. */
  const [pick, setPick] = usePick()
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => () => upload.current?.abort(), [])

  const picked = pick === 'default' ? null : pick
  const shown = picked
    ? {
        key: picked.url,
        image: picked.still?.url ?? picked.url,
        video: picked.kind === 'video' ? picked.url : null,
      }
    : background && pick !== 'default'
      ? {
          key: background.image,
          image: backgroundSrc(background.image),
          video: background.video && backgroundSrc(background.video),
        }
      : null
  const optionsChanged = (['dim', 'blur', 'x', 'y'] as const).some(
    (name) => options[name] !== saved[name],
  )
  const changed =
    pick === 'default' ? background !== null : picked !== null || (shown && optionsChanged)
  const set = (change: Partial<BackgroundOptions>) => setOptions((now) => ({ ...now, ...change }))

  const choose = async (file: File | undefined) => {
    if (!file || saving || problem) return
    setError(null)
    setReading(true)
    try {
      setPick(await pickBackground(file))
      set({ x: 50, y: 50 })
    } catch (reason) {
      setError(reason instanceof PickError ? reason.message : 'This file cannot be read.')
    }
    setReading(false)
  }

  const reset = () => {
    setPick(background ? 'default' : null)
    setOptions(BACKGROUND_DEFAULTS)
    setError(null)
  }

  /** Sends the files first. What is saved changes only after that, all at once. */
  const store = async (): Promise<string | null> => {
    if (pick === 'default') {
      const result = await saveBackgroundAction(null)
      return result.ok ? null : result.error
    }
    let files = background && {
      image: background.image,
      small: background.small,
      video: background.video,
    }
    if (picked) {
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
      if (!image.ok) return image.error
      let video: string | null = null
      if (picked.kind === 'video') {
        const answer = await sendBackground(
          'video',
          picked.file,
          (part) => setProgress(stillPart + part * (1 - stillPart)),
          signal,
        )
        if (!answer.ok) return answer.error
        video = answer.files.video ?? null
      }
      files = { image: image.files.image!, small: image.files.small!, video }
    }
    if (!files) return null
    const result = await saveBackgroundAction({ ...options, ...files })
    return result.ok ? null : result.error
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !changed) return
    setSaving(true)
    setError(null)
    try {
      const failed = await store()
      if (failed) setError(failed)
      else {
        setPick(null)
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
    if (!shown || saving || event.button !== 0) return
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
    <form onSubmit={save}>
      <Card>
        <CardHeader>
          <CardTitle>Background</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-6">
          <div
            {...drop}
            role="group"
            aria-label="Background preview"
            onPointerDown={focus}
            className={cn(
              'relative isolate aspect-video overflow-hidden rounded-2xl bg-background ring-1 ring-foreground/10',
              shown && 'cursor-crosshair',
              dragging && 'ring-3 ring-primary',
            )}
          >
            {shown && (
              <BackgroundLayers
                key={shown.key}
                image={shown.image}
                video={shown.video}
                // The preview is about a third as wide as a screen, so the blur is as well.
                options={{ ...options, blur: Math.round(options.blur / 3) }}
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
            {shown && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute size-5 -translate-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.5)]"
                style={{ left: `${options.x}%`, top: `${options.y}%` }}
              />
            )}
          </div>

          <div className="grid gap-2">
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              aria-label="Background file"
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
                {reading ? <Spinner /> : <ImagePlusIcon />} {shown ? 'Replace' : 'Choose'}
                <span className="sr-only">Background</span>
              </Button>
              {shown && (
                <Button type="button" variant="ghost" disabled={saving} onClick={reset}>
                  <RotateCcwIcon /> Use default
                  <span className="sr-only">Background</span>
                </Button>
              )}
            </div>
            <FieldDescription>
              An image (up to {MAX_BACKGROUND_IMAGE_MB} MB) or an MP4 or WebM video (up to{' '}
              {MAX_BACKGROUND_VIDEO_MB} MB, played without sound). You can also drop it here.
            </FieldDescription>
            <FieldDescription>
              Only seen when signed in. Sign-in and public pages keep the built-in background.
            </FieldDescription>
            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem} The built-in background is used until this is fixed.
              </p>
            )}
          </div>

          {shown && (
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
      </Card>
    </form>
  )
}

/** Holds what was picked, and releases its preview addresses when it is no longer needed. */
function usePick() {
  const [pick, setPick] = useState<PickedBackground | 'default' | null>(null)
  useEffect(() => () => releaseBackground(pick === 'default' ? null : pick), [pick])
  return [pick, setPick] as const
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
