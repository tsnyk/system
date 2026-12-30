"use client"

import * as React from "react"

import { PipetteIcon } from "@/components/icons"
import { FieldError } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"
import { parseHex } from "@/system/accent"

/** Hue 0-360, saturation and value (brightness) 0-100. */
export interface Hsv {
  h: number
  s: number
  v: number
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6
    const light = (v / 100) * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1)))
    return Math.round(light * 255)
      .toString(16)
      .padStart(2, "0")
  }
  return `#${channel(5)}${channel(3)}${channel(1)}`
}

/** Greys have no hue, and black no saturation either; those are taken from `keep`. */
export function hexToHsv(hex: string, keep: Hsv = { h: 0, s: 0, v: 0 }): Hsv {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const range = max - Math.min(r, g, b)
  if (max === 0) return { ...keep, v: 0 }
  if (range === 0) return { h: keep.h, s: 0, v: max * 100 }
  const sector =
    max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4
  return { h: sector * 60, s: (range / max) * 100, v: max * 100 }
}

const percent = (value: number) => Math.min(100, Math.max(0, value))
/** What people paste may have spaces anywhere. */
const readHex = (text: string) => parseHex(text.replace(/\s+/g, ""))

const HUES = "linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)"

/** Not in TypeScript's DOM types yet; only some desktop browsers have it. */
type EyeDropperWindow = Window & {
  EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> }
}
const never = () => () => {}

/** Picks any colour: an area to drag in, a hue slider and a box for the hex code. */
export function ColourPicker({
  value,
  onChange,
}: {
  /** `#rrggbb`, lower case */
  value: string
  onChange: (hex: string) => void
}) {
  // Kept here as well, because hex forgets the hue of greys and rounds: the handle would jump.
  const [own, setOwn] = React.useState(() => ({ hex: value, hsv: hexToHsv(value) }))
  // What is being typed, or null to show the current colour.
  const [text, setText] = React.useState<string | null>(null)
  const [invalid, setInvalid] = React.useState(false)
  const errorId = React.useId()
  // False on the server and for the first render, so both produce the same HTML.
  const hasEyeDropper = React.useSyncExternalStore(
    never,
    () => "EyeDropper" in window,
    () => false
  )

  if (value !== own.hex) {
    // Changed from outside, e.g. by a swatch.
    setOwn({ hex: value, hsv: hexToHsv(value, own.hsv) })
    setText(null)
    setInvalid(false)
  }

  const { hsv } = own
  const choose = (next: Hsv, typed: string | null = null) => {
    const hex = hsvToHex(next)
    setOwn({ hex, hsv: next })
    setText(typed)
    setInvalid(false)
    onChange(hex)
  }

  const type = (typed: string) => {
    const hex = readHex(typed)
    if (hex) choose(hexToHsv(hex, hsv), typed)
    else setText(typed)
  }
  const stopTyping = () => {
    if (text === null) return
    if (text.trim() === "" || readHex(text)) {
      setText(null)
      setInvalid(false)
    } else {
      setInvalid(true)
    }
  }

  const dropColour = async () => {
    const { EyeDropper } = window as EyeDropperWindow
    if (!EyeDropper) return
    try {
      const hex = readHex((await new EyeDropper().open()).sRGBHex)
      if (hex) choose(hexToHsv(hex, hsv))
    } catch {
      // Cancelled with Escape.
    }
  }

  return (
    <div className="grid gap-2">
      <ColourArea hsv={hsv} hex={own.hex} onChange={choose} />
      <input
        type="range"
        min={0}
        max={359}
        value={Math.min(359, Math.round(hsv.h))}
        aria-label="Hue"
        onChange={(event) => choose({ ...hsv, h: Number(event.target.value) })}
        style={
          {
            "--hues": HUES,
            "--thumb": hsvToHex({ h: hsv.h, s: 100, v: 100 }),
          } as React.CSSProperties
        }
        className={cn(
          "h-11 w-full min-w-0 cursor-pointer appearance-none rounded-full bg-transparent forced-color-adjust-none outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          // Each browser drops a rule that names the other's parts, so both are spelled out.
          "[&::-webkit-slider-runnable-track]:h-3 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:[background:var(--hues)]",
          "[&::-moz-range-track]:h-3 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:[background:var(--hues)]",
          "[&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-(--thumb) [&::-webkit-slider-thumb]:shadow-(--liquid-control)",
          "[&::-moz-range-thumb]:box-border [&::-moz-range-thumb]:size-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-4 [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-(--thumb) [&::-moz-range-thumb]:shadow-(--liquid-control)"
        )}
      />
      <InputGroup>
        <InputGroupAddon>
          <span
            aria-hidden="true"
            className="size-5 rounded-full ring-1 ring-foreground/15 forced-color-adjust-none"
            style={{ backgroundColor: own.hex }}
          />
          <InputGroupText>Hex</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Hex code"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="font-mono"
          value={text ?? own.hex}
          onChange={(event) => type(event.target.value)}
          onBlur={stopTyping}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            // Enter would save the last valid colour instead of what stands here.
            if (text !== null && !readHex(text)) event.preventDefault()
            stopTyping()
          }}
        />
        {hasEyeDropper && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-sm"
              aria-label="Pick a colour from the screen"
              title="Pick a colour from the screen"
              onClick={dropColour}
            >
              <PipetteIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      {invalid && <FieldError id={errorId}>Not a hex code. Example: #33aa77</FieldError>}
    </div>
  )
}

/** Saturation across, brightness down, for the current hue. */
function ColourArea({
  hsv,
  hex,
  onChange,
}: {
  hsv: Hsv
  hex: string
  onChange: (hsv: Hsv) => void
}) {
  const moveTo = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onChange({
      h: hsv.h,
      s: percent(((event.clientX - box.left) / box.width) * 100),
      v: percent(100 - ((event.clientY - box.top) / box.height) * 100),
    })
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const step = event.shiftKey ? 10 : 1
    const s = Math.round(hsv.s)
    const v = Math.round(hsv.v)
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: percent(s - step) },
      ArrowRight: { s: percent(s + step) },
      ArrowUp: { v: percent(v + step) },
      ArrowDown: { v: percent(v - step) },
      PageUp: { v: percent(v + 10) },
      PageDown: { v: percent(v - 10) },
      Home: { s: 0 },
      End: { s: 100 },
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault() // the page would scroll
    onChange({ ...hsv, ...move })
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Saturation and brightness"
      // A slider has one number; the text says both.
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(hsv.s)}
      aria-valuetext={`Saturation ${Math.round(hsv.s)}%, brightness ${Math.round(hsv.v)}%`}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return
        // The drag goes on outside the area, up to its edge.
        event.currentTarget.setPointerCapture(event.pointerId)
        moveTo(event)
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event)
      }}
      // `touch-none`: a finger here drags the handle, and never scrolls the page.
      className="relative h-45 w-full cursor-crosshair touch-none rounded-xl forced-color-adjust-none outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      style={{
        background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${hsvToHex({ h: hsv.h, s: 100, v: 100 })})`,
      }}
    >
      <span
        className="pointer-events-none absolute size-7 -translate-1/2 rounded-full border-4 border-white shadow-md ring-1 ring-black/20"
        style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, backgroundColor: hex }}
      />
    </div>
  )
}
