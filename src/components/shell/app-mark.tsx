import type React from 'react'

import type { SystemApp } from '@/apps/registry'
import { cn } from '@/lib/utils'

/** The built-in hue of the system's own pages (violet), until another is set on /-/customization. */
export const SYSTEM_ACCENT_HUE = 285

/**
 * Props that give an element (and everything inside it) another accent: every accent token
 * (`primary`, `ring`, `brand-soft` …) is re-derived from `hue` for that subtree.
 *   <li {...accentScope(app.accentHue)}>…</li>
 */
export function accentScope(hue: number): {
  'data-accent': ''
  style: React.CSSProperties
} {
  return { 'data-accent': '', style: { '--accent-hue': hue } as React.CSSProperties }
}

/**
 * Sets the accent of the whole page. A <style> in the HTML, so the first paint has the right
 * colour, and not an inline style on <html>: a later one (the open app's) can then replace it.
 */
export function PageAccent({ hue }: { hue: number }) {
  // Number() because this ends up in CSS: nothing but a number may get through.
  return <style>{`:root{--accent-hue:${Number(hue)}}`}</style>
}

/**
 * An app's mark: its `logo` (or else its `icon`) on a tile in its own accent.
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
