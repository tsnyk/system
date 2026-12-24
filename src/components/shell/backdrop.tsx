'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useLayoutEffect, useRef, type ComponentType } from 'react'

import { APPS } from '@/apps/registry'
import { cn } from '@/lib/utils'
import type { Accent } from '@/system/accent'
import type { SystemBackgrounds } from '@/system/background/settings'

import { PageAccent } from './app-mark'
import { CustomBackground } from './custom-background'
import { findApp } from './nav'
import { SystemMotif } from './system-motif'

/** How fast the motif drifts towards the top left, in px per second. */
const DRIFT_SPEED = 30
/** Radius of the highlight that follows the pointer. */
const SPOT_RADIUS = 280
/** How long a click's ripple runs, and how far it travels. */
const RIPPLE_MS = 900
const RIPPLE_REACH = 520
const DRIFT_CLASS = 'animate-motif-drift'

/**
 * The page behind the shell. It follows the page you are on:
 * - sets the accent of <html> to the open app's `accentHue` (`systemAccent` on the dashboard and
 *   system pages; a chosen one also wins in the apps, see accentVars), so the whole theme, menus and
 *   dialogs included, takes that accent. A <style> element rather than an effect, so the first
 *   paint already has the right colour.
 * - draws the app's `motif` (or the system's) very faintly, fixed behind the content and
 *   decorative only. It drifts diagonally towards the top left without an end: the layer is one
 *   pattern tile larger than the screen and moves by exactly one tile per loop.
 * - a brighter copy of the same motif shows through a soft spot that trails the pointer on a
 *   spring, and a click sends a ring out from where it landed.
 * The page's glows come from `body::before` in globals.css. Reduced motion stops all of it.
 * An own background (/-/customization) replaces the motif and the glows, in every app.
 */
export function ShellBackdrop({
  systemAccent,
  backgrounds,
}: {
  systemAccent: Accent
  backgrounds: SystemBackgrounds
}) {
  const app = findApp(APPS, usePathname())
  const Motif = app ? app.motif : SystemMotif
  return (
    <>
      <PageAccent accent={app?.accentHue ?? systemAccent} />
      <CustomBackground
        backgrounds={backgrounds}
        fallback={Motif && <AnimatedMotif key={app?.slug ?? 'system'} Motif={Motif} />}
      />
    </>
  )
}

function AnimatedMotif({ Motif }: { Motif: ComponentType<{ className?: string }> }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const spotRef = useRef<HTMLDivElement>(null)
  // The drift loops over one tile of the motif's repeating pattern (the outermost one). Both
  // layers get it in the same frame, so they stay in step.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    let w = 0
    let h = 0
    root.querySelectorAll('pattern').forEach((pattern) => {
      const pw = Number(pattern.getAttribute('width'))
      const ph = Number(pattern.getAttribute('height'))
      if (pw * ph > w * h) [w, h] = [pw, ph]
    })
    if (!(w > 0 && h > 0)) return
    root.querySelectorAll<HTMLElement>('[data-drift]').forEach((layer) => {
      layer.style.setProperty('--tile-w', `${w}px`)
      layer.style.setProperty('--tile-h', `${h}px`)
      layer.style.animationDuration = `${Math.hypot(w, h) / DRIFT_SPEED}s`
      layer.classList.add(DRIFT_CLASS)
    })
  }, [])

  useEffect(() => {
    const spot = spotRef.current
    if (!spot) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const fine = window.matchMedia('(pointer: fine)')
    if (reduce.matches || !fine.matches) return

    // A critically damped spring towards the pointer, as in a cursor that has some weight.
    const target = { x: -9999, y: -9999 }
    const pos = { x: -9999, y: -9999 }
    const vel = { x: 0, y: 0 }
    let power = 0
    let inside = false
    let ripple: { x: number; y: number; start: number } | null = null
    let frame = 0
    let last = performance.now()

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      const stiffness = 220
      const damping = 2 * Math.sqrt(stiffness) * 0.85
      for (const axis of ['x', 'y'] as const) {
        if (pos[axis] < -9000) pos[axis] = target[axis]
        const force = (target[axis] - pos[axis]) * stiffness - vel[axis] * damping
        vel[axis] += force * dt
        pos[axis] += vel[axis] * dt
      }
      power += ((inside ? 1 : 0) - power) * (1 - Math.exp(-(inside ? 6 : 3) * dt))

      const layers = [
        `radial-gradient(circle ${SPOT_RADIUS}px at ${pos.x}px ${pos.y}px, rgb(0 0 0 / ${power}), transparent)`,
      ]
      if (ripple) {
        const t = (now - ripple.start) / RIPPLE_MS
        if (t >= 1) ripple = null
        else {
          const eased = 1 - (1 - t) ** 3
          const r = eased * RIPPLE_REACH
          const a = (1 - t) * 0.9
          layers.push(
            `radial-gradient(circle ${r + 48}px at ${ripple.x}px ${ripple.y}px, transparent ${Math.max(r - 48, 0)}px, rgb(0 0 0 / ${a}) ${r}px, transparent ${r + 48}px)`,
          )
        }
      }
      spot.style.maskImage = layers.join(',')
      spot.style.webkitMaskImage = spot.style.maskImage

      const settled =
        Math.abs(vel.x) + Math.abs(vel.y) < 0.5 && Math.abs(power - (inside ? 1 : 0)) < 0.01
      frame = settled && !ripple ? 0 : requestAnimationFrame(tick)
    }
    const wake = () => {
      if (!frame) {
        last = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      target.x = event.clientX
      target.y = event.clientY
      inside = true
      wake()
    }
    const onLeave = () => {
      inside = false
      wake()
    }
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      ripple = { x: event.clientX, y: event.clientY, start: performance.now() }
      wake()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [])

  const layer = (
    <div
      data-drift=""
      className="absolute top-0 left-0 h-[calc(100%+var(--tile-h,0px))] w-[calc(100%+var(--tile-w,0px))] will-change-transform"
    >
      <Motif className="size-full" />
    </div>
  )

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-1 animate-page overflow-hidden text-primary"
    >
      {/* The motif everywhere, faded out towards the middle, where the content is. */}
      <div
        className={cn(
          'absolute inset-0 overflow-hidden opacity-[0.12] dark:opacity-[0.14]',
          '[mask-image:radial-gradient(ellipse_at_center,rgb(0_0_0/0.35)_10%,black_70%)]',
        )}
      >
        {layer}
      </div>
      {/* The same motif, brighter, only where the pointer is (mask set by the effect). */}
      <div
        ref={spotRef}
        className="absolute inset-0 overflow-hidden opacity-[0.45] dark:opacity-[0.5]"
        style={{ maskImage: 'linear-gradient(transparent, transparent)' }}
      >
        {layer}
      </div>
    </div>
  )
}

/** The system's motif, drifting the same way, for pages outside the shell (sign-in, legal, public). */
export function SystemBackdrop() {
  return <AnimatedMotif Motif={SystemMotif} />
}
