import type React from 'react'

import type { SystemApp } from '@/apps/registry'
import { cn } from '@/lib/utils'
import { accentVars, chosenVars, type Accent } from '@/system/accent'

/**
 * Props that give an element (and everything inside it) another accent: every accent token
 * (`primary`, `ring`, `brand-soft` …) is re-derived for that subtree, in light and dark mode. A number
 * is the hue of an app, used unless a colour was chosen for the system; the system's own accent can
 * also be an exact colour.
 *   <li {...accentScope(app.accentHue)}>…</li>
 */
export function accentScope(accent: number | Accent): {
  'data-accent': ''
  style: React.CSSProperties
} {
  return { 'data-accent': '', style: accentVars(accent) as React.CSSProperties }
}

/**
 * Sets the accent of the whole page. A <style> in the HTML, so the first paint has the right
 * colour, and not an inline style on <html>: a later one (the open app's) can then replace it. It
 * replaces all of it, because accentVars() always has the full set.
 * `forApps`: every app on the page takes this colour instead of its own. Set once, in the root layout.
 */
export function PageAccent(
  props: { accent: number | Accent; forApps?: false } | { accent: Accent; forApps: boolean },
) {
  const all = { ...accentVars(props.accent), ...(props.forApps && chosenVars(props.accent)) }
  const vars = Object.entries(all).map(([name, value]) => `${name}:${value}`)
  return <style>{`:root{${vars.join(';')}}`}</style>
}

/**
 * An app's mark: its `logo` (or else its `icon`) on a tile in the app's accent.
 *   tone="solid"  accent fill (headers, the app you are in)
 *   tone="soft"   tinted fill (cards, lists)
 * Sizes: sm 32px (10px corners), md 40px (12px), lg 48px (14px).
 */
export function AppMark({
  app,
  tone = 'soft',
  size = 'md',
  className,
}: {
  app: Pick<SystemApp, 'icon' | 'logo' | 'accentHue'>
  tone?: 'solid' | 'soft'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const Mark = app.logo ?? app.icon
  return (
    <span
      {...accentScope(app.accentHue)}
      className={cn(
        'flex shrink-0 items-center justify-center',
        tone === 'solid'
          ? 'bg-primary text-primary-foreground'
          : 'bg-brand-soft text-brand-soft-foreground',
        size === 'sm' && 'size-8 rounded-[10px] [&>svg]:size-4.5',
        size === 'md' && 'size-10 rounded-[12px] [&>svg]:size-5',
        size === 'lg' && 'size-12 rounded-[14px] [&>svg]:size-6',
        className,
      )}
    >
      <Mark />
    </span>
  )
}
