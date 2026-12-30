'use client'

import { useEffect } from 'react'

import { lensMap, type LensSize } from '@/lib/liquid-lens'

const SVG = 'http://www.w3.org/2000/svg'
const GLASS = '.glass, .glass-strong, .glass-sidebar, [class*=":glass-sidebar"]'
/** Every lens costs graphics memory. Past these, glass is only frosted. */
const MAX_LENSES = 12
const MIN_SIDE = 36
/** How far the edges bend, in pixels. Negative: towards the middle, never past the edge. */
const BEND = -80

/**
 * The moving parts of the liquid glass in globals.css; it draws nothing itself.
 *  - The highlight of a control follows the mouse.
 *  - In Chrome and Edge on a computer, the edges of glass bend what is behind them. Other browsers cannot use
 *    an SVG filter as a backdrop, and phones save the work: they keep the frosted glass of the CSS.
 */
export function LiquidGlass() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return
    const stopLight = followPointer()
    const stopLenses = canRefract() ? bendEdges() : undefined
    return () => {
      stopLight()
      stopLenses?.()
    }
  }, [])
  return null
}

const canRefract = () =>
  /\bChrome\//.test(navigator.userAgent) &&
  !window.matchMedia('(prefers-reduced-transparency: reduce)').matches

function followPointer() {
  let frame = 0
  let last: PointerEvent | null = null
  const move = (event: PointerEvent) => {
    last = event
    frame ||= requestAnimationFrame(() => {
      frame = 0
      const control = last?.target instanceof Element && last.target.closest('.liquid-light')
      if (!last || !(control instanceof HTMLElement)) return
      const box = control.getBoundingClientRect()
      control.style.setProperty('--light-x', `${Math.round(last.clientX - box.left)}px`)
      control.style.setProperty('--light-y', `${Math.round(last.clientY - box.top)}px`)
    })
  }
  document.addEventListener('pointermove', move, { passive: true })
  return () => {
    document.removeEventListener('pointermove', move)
    cancelAnimationFrame(frame)
  }
}

interface Lens {
  filter: SVGFilterElement
  size: string
}

function bendEdges() {
  const host = document.createElementNS(SVG, 'svg')
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('width', '0')
  host.setAttribute('height', '0')
  host.style.position = 'absolute'
  document.body.append(host)

  const lenses = new Map<HTMLElement, Lens>()
  let count = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const remove = (element: HTMLElement) => {
    const lens = lenses.get(element)
    if (!lens) return
    element.style.removeProperty('backdrop-filter')
    lens.filter.remove()
    lenses.delete(element)
    resized.unobserve(element)
  }

  const update = () => {
    timer = undefined
    const found = [...document.querySelectorAll<HTMLElement>(GLASS)]
      .filter((element) => Math.min(element.offsetWidth, element.offsetHeight) >= MIN_SIDE)
      .slice(0, MAX_LENSES)
    for (const element of [...lenses.keys()]) if (!found.includes(element)) remove(element)
    for (const element of found) {
      const size: LensSize = {
        width: element.offsetWidth,
        height: element.offsetHeight,
        radius: parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0,
      }
      const key = `${size.width} ${size.height} ${size.radius}`
      const old = lenses.get(element)
      if (old?.size === key) continue
      // A new id each time: Chrome keeps the picture of a filter that changes in place.
      const id = `liquid-lens-${++count}`
      const filter = lensFilter(id, size)
      host.append(filter)
      element.style.backdropFilter = `blur(3px) url("#${id}") saturate(1.6)`
      old?.filter.remove()
      lenses.set(element, { filter, size: key })
      if (!old) resized.observe(element)
    }
  }
  // Not at once: a panel that slides or grows would otherwise get a new lens in every frame.
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(update, 120)
  }

  const resized = new ResizeObserver(schedule)
  const added = new MutationObserver((changes) => {
    // While typing in an editor only text changes.
    const elements = changes.some((change) =>
      [...change.addedNodes, ...change.removedNodes].some((node) => node instanceof HTMLElement),
    )
    if (elements) schedule()
  })
  added.observe(document.body, { childList: true, subtree: true })
  schedule()

  return () => {
    clearTimeout(timer)
    added.disconnect()
    for (const element of [...lenses.keys()]) remove(element)
    resized.disconnect()
    host.remove()
  }
}

function lensFilter(id: string, size: LensSize) {
  const filter = document.createElementNS(SVG, 'filter')
  const box = { x: '0', y: '0', width: String(size.width), height: String(size.height) }
  set(filter, {
    id,
    ...box,
    filterUnits: 'userSpaceOnUse',
    primitiveUnits: 'userSpaceOnUse',
    'color-interpolation-filters': 'sRGB',
  })
  const map = document.createElementNS(SVG, 'feImage')
  set(map, { ...box, href: lensMap(size), preserveAspectRatio: 'none', result: 'map' })
  const bend = document.createElementNS(SVG, 'feDisplacementMap')
  set(bend, {
    in: 'SourceGraphic',
    in2: 'map',
    scale: String(BEND),
    xChannelSelector: 'R',
    yChannelSelector: 'B',
  })
  filter.append(map, bend)
  return filter
}

function set(element: Element, attributes: Record<string, string>) {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value)
}
