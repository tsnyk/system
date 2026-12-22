'use client'

import { usePathname } from 'next/navigation'

import { APPS } from '@/apps/registry'
import { cn } from '@/lib/utils'

import { SYSTEM_ACCENT_HUE } from './app-mark'
import { findApp } from './nav'
import { SystemMotif } from './system-motif'

/**
 * The page behind the shell. It follows the page you are on:
 * - sets `--accent-hue` on <html> to the open app's `accentHue` (285 on the dashboard and system
 *   pages), so the whole theme, menus and dialogs included, takes the app's accent. A <style>
 *   element rather than an effect, so the first paint already has the right colour.
 * - draws the app's `motif` (or the system's) very faintly, fixed behind the content and
 *   decorative only. The page's glows come from `body::before` in globals.css.
 */
export function ShellBackdrop() {
  const app = findApp(APPS, usePathname())
  const hue = app?.accentHue ?? SYSTEM_ACCENT_HUE
  const Motif = app ? app.motif : SystemMotif
  return (
    <>
      <style>{`:root{--accent-hue:${Number(hue)}}`}</style>
      {Motif && (
        <div
          key={app?.slug ?? 'system'}
          aria-hidden="true"
          className={cn(
            'pointer-events-none fixed inset-0 -z-1 animate-page overflow-hidden text-primary',
            'opacity-[0.07] dark:opacity-[0.09]',
            // Fades out towards the middle, where the content is.
            '[mask-image:radial-gradient(ellipse_at_center,transparent_15%,black_75%)]',
          )}
        >
          <Motif className="size-full" />
        </div>
      )}
    </>
  )
}
