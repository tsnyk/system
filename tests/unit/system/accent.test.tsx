import { readFileSync } from 'node:fs'

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { accentScope, PageAccent } from '@/components/shell/app-mark'
import {
  accentColours,
  accentFromHex,
  accentToHex,
  contrast,
  DEFAULT_ACCENT,
  hexToOklch,
  oklchToHex,
  parseHex,
  type Accent,
} from '@/system/accent'

vi.setConfig({ testTimeout: 30_000 })

const MODES = ['light', 'dark'] as const
type Mode = (typeof MODES)[number]
type Vars = Record<string, string>

/* A small stand-in for the browser: the theme of globals.css, with var() and calc() worked out. */

const CSS = readFileSync('src/app/globals.css', 'utf8')
const declarations = (css: string): Vars =>
  Object.fromEntries(
    [...css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].map(([, name, value]) => [name, value.trim()]),
  )
const block = (selector: string) => {
  const start = CSS.indexOf(`\n${selector} {`)
  expect(start).toBeGreaterThan(0)
  return declarations(CSS.slice(start, CSS.indexOf('\n}', start)))
}
const THEME = { light: block(':root,\n[data-accent]'), dark: block('.dark,\n.dark [data-accent]') }

/** What `var(name)` gives, or null: like a browser, `initial` and an unset var() count as not set. */
function lookup(vars: Vars, name: string): string | null {
  return vars[name] === undefined || vars[name] === 'initial' ? null : resolve(vars, vars[name])
}
function resolve(vars: Vars, value: string): string | null {
  const start = value.indexOf('var(')
  if (start < 0) return value
  let end = start + 4
  for (let depth = 1; depth > 0; end++) depth += { '(': 1, ')': -1 }[value[end]] ?? 0
  const [, name, fallback] = /^(--[\w-]+)(?:,\s*([^]*))?$/.exec(value.slice(start + 4, end - 1))!
  const found = lookup(vars, name) ?? (fallback === undefined ? null : resolve(vars, fallback))
  if (found === null) return null
  return resolve(vars, value.slice(0, start) + found + value.slice(end))
}
function toHex(css: string): string {
  if (css.startsWith('#')) return css
  let flat = css.replace(/^oklch\(|\)$/g, '').replace(/\/.*$/, '')
  const calc = /calc\(([^()]*)\)/
  while (calc.test(flat)) flat = flat.replace(calc, (_, sum) => String(evaluate(sum)))
  const [l, c, h] = flat.trim().split(/\s+/).map(Number)
  return oklchToHex({ l, c, h })
}
const evaluate = (sum: string) =>
  sum.split(' + ').reduce(
    (total, term) =>
      total +
      term
        .split(' - ')
        .map((part) => part.split('*').reduce((product, n) => product * Number(n), 1))
        .reduce((a, b) => a - b),
    0,
  )

const styleOf = (accent: number | Accent) =>
  declarations(renderToStaticMarkup(<PageAccent accent={accent} />))
const scopeOf = (accent: number | Accent): Vars =>
  Object.fromEntries(Object.entries(accentScope(accent).style).map(([k, v]) => [k, String(v)]))

/** The theme's colours on <html> after these PageAccents, or inside an accentScope on that page. */
function look(
  mode: Mode,
  page: (number | Accent)[],
  scope?: number | Accent,
  chosen?: Accent, // for the apps too, as the root layout does
) {
  const first = chosen && renderToStaticMarkup(<PageAccent accent={chosen} forApps />)
  const root = {
    '--accent-hue': '285',
    ...(first && declarations(first)),
    ...Object.assign({}, ...page.map((a) => styleOf(a))),
  }
  // An element inherits the custom properties of its page; the theme applies to it anew.
  const vars = { ...root, ...(scope !== undefined && scopeOf(scope)), ...THEME.light }
  if (mode === 'dark') Object.assign(vars, THEME.dark)
  const known: Vars = {}
  return (token: string) => (known[token] ??= toHex(lookup(vars, `--${token}`)!))
}
const TOKENS = [
  ...['background', 'foreground', 'card', 'primary', 'primary-foreground', 'primary-text', 'ring'],
  ...['brand-soft', 'brand-soft-foreground', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5'],
  ...['glow-1', 'glow-2', 'glow-3'],
]
const all = (get: (token: string) => string) => TOKENS.map((token) => `${token} ${get(token)}`)

const steps = [0, 64, 128, 191, 255]
const SWEEP = [
  ...steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => [r, g, b]))),
  // Around the lightness where white and black text are equally readable.
  ...Array.from({ length: 40 }, (_, i) => [100 + i, 100 + i, 100 + i]),
  ...[
    [59, 130, 246],
    [1, 0, 0],
    [254, 255, 255],
    [255, 224, 224],
  ],
].map((rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, '0')).join('')}`)

describe('colour maths', () => {
  it('converts to OKLCH and back without a loss', () => {
    for (const hex of SWEEP) expect(oklchToHex(hexToOklch(hex))).toBe(hex)
    const red = hexToOklch('#ff0000')
    expect(red.l).toBeCloseTo(0.628, 3)
    expect(red.c).toBeCloseTo(0.2577, 3)
    expect(red.h).toBeCloseTo(29.23, 1)
    expect(hexToOklch('#808080')).toMatchObject({ c: 0, h: 0 })
  })

  it('gives up chroma, not lightness or hue, for colours a screen cannot show', () => {
    const shown = hexToOklch(oklchToHex({ l: 0.5, c: 0.4, h: 150 }))
    expect(shown.l).toBeCloseTo(0.5, 1)
    expect(Math.abs(shown.h - 150)).toBeLessThan(2)
    expect(oklchToHex({ l: 1.2, c: 0.1, h: 20 })).toBe('#ffffff')
  })

  it('measures contrast as WCAG does', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  })

  it('reads hex codes and makes accents of them', () => {
    expect(parseHex(' 3A7 ')).toBe('#33aa77')
    expect(parseHex('#12345')).toBeNull()
    expect(accentFromHex('#808080')).toEqual({ hue: 0, hex: '#808080' })
    expect(accentToHex(accentFromHex('#ffcc00'))).toBe('#ffcc00')
    // The built-in violet as a hex is close to what light mode shows.
    expect(accentToHex(DEFAULT_ACCENT)).toBe(look('light', [DEFAULT_ACCENT])('primary'))
  })
})

describe.each(MODES)('a chosen colour in %s mode', (mode) => {
  it('is readable, whatever the colour', () => {
    for (const hex of SWEEP) {
      const get = look(mode, [accentFromHex(hex)])
      const at = (a: string, b: string) => contrast(get(a), get(b))
      for (const surface of ['background', 'card', 'popover', 'muted', 'secondary', 'accent']) {
        expect(at('primary', surface), `${hex} fill on ${surface}`).toBeGreaterThanOrEqual(3)
        expect(at('primary-text', surface), `${hex} text on ${surface}`).toBeGreaterThanOrEqual(4.5)
        expect(at('muted-foreground', surface), `${hex} grey text`).toBeGreaterThanOrEqual(4.5)
      }
      expect(at('primary-foreground', 'primary'), `${hex} on fill`).toBeGreaterThanOrEqual(4.5)
      expect(at('brand-soft-foreground', 'brand-soft'), `${hex} soft`).toBeGreaterThanOrEqual(4.5)
      expect(at('ring', 'background'), `${hex} ring`).toBeGreaterThanOrEqual(3)
    }
  })

  it('is used exactly wherever it stands out, and keeps its hue where it has to move', () => {
    for (const hex of SWEEP) {
      const fill = look(mode, [accentFromHex(hex)])('primary')
      expect(fill).toBe(accentColours(hex, mode).fill)
      if (contrast(hex, mode === 'light' ? '#e8e8e8' : '#2b2b2b') >= 3.1) expect(fill).toBe(hex)
      const [from, to] = [hexToOklch(hex), hexToOklch(fill)]
      const turn = Math.abs(((to.h - from.h + 540) % 360) - 180)
      if (to.c > 0.05) expect(turn, `${hex} to ${fill}`).toBeLessThan(3)
    }
  })

  it('makes a grey interface of a grey', () => {
    for (const hex of ['#808080', '#000000', '#ffffff']) {
      for (const line of all(look(mode, [accentFromHex(hex)]))) {
        expect(line).toMatch(/ #(..)\1\1$/)
      }
    }
  })

  it('keeps the steps of a chart apart', () => {
    for (const hex of ['#000000', '#3b82f6', '#ffcc00', '#808080', '#ffffff']) {
      const get = look(mode, [accentFromHex(hex)])
      const levels = [1, 2, 3, 4, 5].map((n) => hexToOklch(get(`chart-${n}`)).l)
      for (let i = 1; i < 5; i++) expect(Math.abs(levels[i] - levels[i - 1])).toBeGreaterThan(0.03)
    }
  })
})

describe.each(MODES)('a colour chosen for the system in %s mode', (mode) => {
  // An older choice is only a hue.
  it.each([accentFromHex('#ff6600'), accentFromHex('#808080'), { hue: 100, hex: null }])(
    'is the colour of every app: $hue $hex',
    (chosen) => {
      const system = all(look(mode, [chosen]))
      for (const app of [25, 75, 225]) {
        expect(all(look(mode, [app], undefined, chosen))).toEqual(system) // the app's pages
        expect(all(look(mode, [], app, chosen))).toEqual(system) // its card or mark elsewhere
        expect(all(look(mode, [app], app, chosen))).toEqual(system)
      }
    },
  )

  it('leaves each app its own hue when nothing was chosen', () => {
    const layout = renderToStaticMarkup(<PageAccent accent={DEFAULT_ACCENT} forApps={false} />)
    expect(layout).not.toContain('--chosen')
    const primary = [25, 75, 225].map((app) => look(mode, [DEFAULT_ACCENT], app)('primary'))
    expect(new Set(primary).size).toBe(3)
    expect(primary[2]).toBe(look(mode, [{ hue: 225, hex: null }])('primary'))
  })
})

describe.each(MODES)('accents of pages and parts of them in %s mode', (mode) => {
  const system = accentFromHex('#ff6600')
  const app = 225

  it('shows only the app on its pages, and the system again on the way back', () => {
    // The root layout's <style> stays, the shell's comes after it and changes with the page.
    expect(all(look(mode, [system, app]))).toEqual(all(look(mode, [app])))
    expect(all(look(mode, [system, system]))).toEqual(all(look(mode, [system])))
    expect(look(mode, [system, app])('primary')).not.toBe(look(mode, [system])('primary'))
  })

  it('keeps an app card on a system page and the system icon on an app page as they are', () => {
    expect(all(look(mode, [system], app))).toEqual(all(look(mode, [app])))
    expect(all(look(mode, [system, app], system))).toEqual(all(look(mode, [system])))
    expect(all(look(mode, [system, app], DEFAULT_ACCENT))).toEqual(all(look(mode, [285])))
  })
})

describe('PageAccent', () => {
  it('lets nothing but a number and a hex code into the CSS', () => {
    const bad = '</style><script>' as never
    for (const accent of [bad, { hue: bad, hex: bad }, { hue: 1, hex: '#000;}body{' }]) {
      const forApps = typeof accent === 'object' && <PageAccent accent={accent} forApps />
      for (const style of [<PageAccent key="a" accent={accent} />, forApps]) {
        if (!style) continue
        expect(renderToStaticMarkup(style)).toMatch(/^<style>:root\{[\w#:;.(), -]*\}<\/style>$/)
      }
    }
  })
})
