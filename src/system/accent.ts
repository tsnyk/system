/**
 * The system's own colour. Safe for the browser too: the form uses it for its preview.
 * `hex` is the exact colour that was chosen, or null when only a hue is known (the built-in
 * violet, or a hue saved before there was a free choice).
 */
export interface Accent {
  /** OKLCH hue, 0-359: tints the greys, and gives all colours when `hex` is null */
  hue: number
  /** `#rrggbb`, lower case */
  hex: string | null
}

export const DEFAULT_ACCENT: Accent = { hue: 285, hex: null }

/** `#rrggbb` in lower case from what people type or paste ("3A7", "#33aa77 "), or null. */
export function parseHex(text: string): string | null {
  const digits = text.trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`
  if (/^[0-9a-f]{3}$/.test(digits)) return `#${digits.replace(/./g, '$&$&')}`
  return null
}

/** OKLCH: lightness 0-1, chroma 0 to about 0.32, hue in degrees. */
export interface Oklch {
  l: number
  c: number
  h: number
}

type Rgb = [number, number, number]

/** sRGB channels (0-1) without the gamma curve, as light adds up. */
function linearRgb(hex: string): Rgb {
  return [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as Rgb
}

export function hexToOklch(hex: string): Oklch {
  const [r, g, b] = linearRgb(hex)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const lab = {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
  const c = Math.hypot(lab.a, lab.b)
  // Greys come out with a chroma of about 1e-8 and a random hue.
  if (c < 0.0005) return { l: lab.l, c: 0, h: 0 }
  return { l: lab.l, c, h: ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360 }
}

function oklchToLinearRgb({ l, c, h }: Oklch): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ]
}

const inGamut = (rgb: Rgb) => rgb.every((value) => value > -0.0001 && value < 1.0001)

/** The nearest colour a normal screen can show: same lightness and hue, less chroma if needed. */
export function oklchToHex(color: Oklch): string {
  const l = Math.min(1, Math.max(0, color.l))
  let rgb = oklchToLinearRgb({ ...color, l })
  if (!inGamut(rgb)) {
    let [low, high] = [0, color.c]
    for (let step = 0; step < 20; step++) {
      const c = (low + high) / 2
      if (inGamut(oklchToLinearRgb({ l, c, h: color.h }))) low = c
      else high = c
    }
    rgb = oklchToLinearRgb({ l, c: low, h: color.h })
  }
  const digits = rgb.map((value) => {
    const linear = Math.min(1, Math.max(0, value))
    const encoded = linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055
    return Math.round(encoded * 255)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${digits.join('')}`
}

function luminance(hex: string): number {
  const [r, g, b] = linearRgb(hex)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast of two `#rrggbb` colours, 1 to 21. */
export function contrast(first: string, second: string): number {
  const [a, b] = [luminance(first), luminance(second)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** The accent of an exact colour. `hex` must be `#rrggbb` in lower case: see parseHex. */
export function accentFromHex(hex: string): Accent {
  return { hue: Math.round(hexToOklch(hex).h) % 360, hex }
}

/** The accent as one colour, for the hex box: `--primary` in light mode when it is only a hue. */
export function accentToHex({ hue, hex }: Accent): string {
  return hex ?? oklchToHex({ l: 0.5, c: 0.17, h: hue })
}

/** Text on the accent and accent-coloured text (WCAG AA). */
export const TEXT_CONTRAST = 4.5
/**
 * Accent fills (buttons, switches) against the page: the WCAG limit for controls. Not 4.5, which
 * would turn every yellow, orange and light blue in light mode into a brown or a navy.
 */
export const FILL_CONTRAST = 3

/** The surface nearest in lightness to the accent, so the worst case: `--accent` in globals.css. */
const SURFACE = { light: { l: 0.94, c: 0.007 }, dark: { l: 0.27, c: 0.009 } }

/** What one mode uses of the chosen colour. */
export interface AccentColours {
  /** `--primary`: the chosen colour itself wherever it stands out from the page */
  fill: string
  /** `--primary-foreground`: white or near-black */
  onFill: string
  /** `text-primary`: the same colour, where needed darker (light mode) or lighter (dark mode) */
  text: string
}

const round = (value: number) => Number(value.toFixed(3))

/** 0 for greys to 1: scales the chroma of everything derived, so a grey gives a grey interface. */
const strengthOf = (hex: string) => round(Math.min(1, hexToOklch(hex).c / 0.12))

/** `hex`, or the nearest lightness towards black or white that has `min` contrast. */
function readable(hex: string, surface: string, towards: 0 | 1, min: number): string {
  if (contrast(hex, surface) >= min) return hex
  const color = hexToOklch(hex)
  let [failing, passing] = [color.l, towards as number]
  let result = towards ? '#ffffff' : '#000000'
  // Every candidate is measured as the hex it ends up as, so rounding cannot break the limit.
  for (let step = 0; step < 12; step++) {
    const l = (failing + passing) / 2
    const candidate = oklchToHex({ ...color, l })
    if (contrast(candidate, surface) >= min) [passing, result] = [l, candidate]
    else failing = l
  }
  return result
}

export function accentColours(hex: string, mode: 'light' | 'dark'): AccentColours {
  // The same rounded values as the theme gets, so this is the surface it really shows.
  const h = accentFromHex(hex).hue
  const k = strengthOf(hex)
  const surface = oklchToHex({ l: SURFACE[mode].l, c: SURFACE[mode].c * k, h })
  const towards = mode === 'light' ? 0 : 1
  const fill = readable(hex, surface, towards, FILL_CONTRAST)
  // Tinted near-black is nicer, but on mid tones only pure black has enough contrast.
  const onFill = ['#ffffff', oklchToHex({ l: 0.18, c: 0.03 * k, h })].find(
    (color) => contrast(color, fill) >= TEXT_CONTRAST,
  )
  return {
    fill,
    onFill: onFill ?? '#000000',
    text: readable(hex, surface, towards, TEXT_CONTRAST),
  }
}

type AccentVars = Record<`--${string}`, string | number>

/**
 * The custom properties the theme in globals.css is derived from, for a hue (apps) or the system's
 * accent. An app's hue is only what it falls back to: a colour chosen for the system, which
 * chosenVars() puts on the page, wins. Always the full set: `initial` clears what an outer scope or
 * an earlier <style> set, and the theme falls back to its colours by hue. Both modes are in it,
 * because CSS alone knows the mode. The values end up in CSS, so anything but a number and a valid
 * hex is replaced.
 */
export function accentVars(accent: number | Accent): AccentVars {
  if (typeof accent !== 'object') {
    const own = ownVars({ hue: accent, hex: null })
    // A var() that is not set counts as `initial`, so only the hue needs a fallback.
    return Object.fromEntries(
      Object.keys(own).map((name) => [
        name,
        `var(${chosenName(name)}${name === '--accent-hue' ? `, ${own[name]}` : ''})`,
      ]),
    )
  }
  return ownVars(accent)
}

/** The colour chosen for the system, for the apps to take over. Only on the page as a whole. */
export function chosenVars(accent: Accent): AccentVars {
  return Object.fromEntries(
    Object.entries(ownVars(accent)).map(([name, value]) => [chosenName(name), value]),
  )
}

const chosenName = (name: string) => name.replace('--accent-', '--chosen-') as `--${string}`

function ownVars({ hue, hex: chosen }: Accent): AccentVars {
  const hex = chosen === null ? null : parseHex(String(chosen))
  const light = hex && accentColours(hex, 'light')
  const dark = hex && accentColours(hex, 'dark')
  return {
    '--accent-hue': Number.isFinite(Number(hue)) ? Number(hue) : DEFAULT_ACCENT.hue,
    '--accent-strength': hex ? strengthOf(hex) : 'initial',
    '--accent-light': light ? light.fill : 'initial',
    '--accent-light-on': light ? light.onFill : 'initial',
    '--accent-light-text': light ? light.text : 'initial',
    '--accent-light-l': light ? round(hexToOklch(light.fill).l) : 'initial',
    '--accent-dark': dark ? dark.fill : 'initial',
    '--accent-dark-on': dark ? dark.onFill : 'initial',
    '--accent-dark-text': dark ? dark.text : 'initial',
    '--accent-dark-l': dark ? round(hexToOklch(dark.fill).l) : 'initial',
  }
}
