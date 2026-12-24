'use client'

import { useCallback, useEffect, useId, useState } from 'react'

import { PlayIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

import type { GridAsset } from '../timeline/photo-grid'

export interface SlideshowSettings {
  seconds: number
  shuffle: boolean
  repeat: boolean
}

const KEY = 'immich:slideshow'
const DEFAULTS: SlideshowSettings = { seconds: 5, shuffle: false, repeat: true }

export function readSettings(): SlideshowSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SlideshowSettings>
    const seconds = Number(raw.seconds)
    return {
      seconds: seconds >= 1 && seconds <= 120 ? seconds : DEFAULTS.seconds,
      shuffle: raw.shuffle ?? DEFAULTS.shuffle,
      repeat: raw.repeat ?? DEFAULTS.repeat,
    }
  } catch {
    return DEFAULTS
  }
}

/** The photo after this one: the next, or any other when shuffled. Null at the end. */
export function nextSlide(
  items: GridAsset[],
  index: number,
  { shuffle, repeat }: SlideshowSettings,
  random = Math.random,
): GridAsset | null {
  if (items.length < 2) return null
  if (shuffle) {
    const other = Math.floor(random() * (items.length - 1))
    return items[other >= index ? other + 1 : other]
  }
  return items[index + 1] ?? (repeat ? items[0] : null)
}

/**
 * Moves on by itself while it plays: photos after the chosen time, videos once they have ended
 * (call `ended`). The screen stays on.
 */
export function useSlideshow({
  items,
  index,
  onGo,
}: {
  items: GridAsset[]
  index: number
  onGo: (item: GridAsset) => void
}) {
  const [playing, setPlaying] = useState<SlideshowSettings | null>(null)
  const [paused, setPaused] = useState(false)
  const item = items[index]

  const stop = useCallback(() => {
    setPlaying(null)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
  }, [])
  const advance = useCallback(() => {
    if (!playing) return
    const next = nextSlide(items, index, playing)
    if (next) onGo(next)
    else stop()
  }, [playing, items, index, onGo, stop])

  const timed = playing !== null && !paused && item?.isImage
  useEffect(() => {
    if (!timed) return
    const timer = setTimeout(advance, playing.seconds * 1000)
    return () => clearTimeout(timer)
  }, [timed, advance, playing])

  const active = playing !== null
  useEffect(() => {
    if (!active) return
    let lock: WakeLockSentinel | undefined
    navigator.wakeLock?.request('screen').then(
      (value) => (lock = value),
      () => undefined,
    )
    return () => void lock?.release().catch(() => undefined)
  }, [active])

  return {
    playing: active,
    paused,
    pause: () => setPaused((value) => !value),
    ended: advance,
    stop,
    start: (settings: SlideshowSettings) => {
      localStorage.setItem(KEY, JSON.stringify(settings))
      setPaused(false)
      setPlaying(settings)
      void document.documentElement.requestFullscreen?.().catch(() => undefined)
    },
  }
}

export function SlideshowDialog({
  open,
  onOpenChange,
  onStart,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onStart: (settings: SlideshowSettings) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Slideshow</DialogTitle>
          <DialogDescription>From this photo on. Videos play to their end.</DialogDescription>
        </DialogHeader>
        <SlideshowForm
          onStart={(settings) => {
            onOpenChange(false)
            onStart(settings)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function SlideshowForm({ onStart }: { onStart: (settings: SlideshowSettings) => void }) {
  const uid = useId()
  const [settings, setSettings] = useState(readSettings)
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        onStart(settings)
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${uid}-seconds`}>Seconds per photo</FieldLabel>
        <Input
          id={`${uid}-seconds`}
          type="number"
          min={1}
          max={120}
          required
          value={settings.seconds || ''}
          onChange={(event) => setSettings({ ...settings, seconds: Number(event.target.value) })}
        />
      </Field>
      <Field orientation="horizontal">
        <FieldLabel htmlFor={`${uid}-shuffle`}>Any order</FieldLabel>
        <Switch
          id={`${uid}-shuffle`}
          checked={settings.shuffle}
          onCheckedChange={(shuffle) => setSettings({ ...settings, shuffle })}
        />
      </Field>
      <Field orientation="horizontal">
        <FieldLabel htmlFor={`${uid}-repeat`}>Start again at the end</FieldLabel>
        <Switch
          id={`${uid}-repeat`}
          checked={settings.repeat}
          onCheckedChange={(repeat) => setSettings({ ...settings, repeat })}
        />
      </Field>
      <DialogFooter>
        <Button type="submit">
          <PlayIcon /> Start
        </Button>
      </DialogFooter>
    </form>
  )
}
