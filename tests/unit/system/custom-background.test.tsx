// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ShellBackdrop } from '@/components/shell/backdrop'
import { DEFAULT_ACCENT } from '@/system/accent'
import { BACKGROUND_DEFAULTS, type SystemBackground } from '@/system/background'

const path = vi.hoisted(() => ({ current: '/-' }))
vi.mock('next/navigation', () => ({ usePathname: () => path.current }))
// Every app with its pages would be loaded for nothing.
vi.mock('@/apps/registry', () => ({
  APPS: [
    { slug: 'books', href: '/-/books', accentHue: 75, motif: () => <svg data-motif="books" /> },
  ],
}))

const media = { reduce: false, listeners: new Set<() => void>() }
let play: ReturnType<typeof vi.spyOn>
let pause: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  media.reduce = false
  path.current = '/-'
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes('reduced-motion') && media.reduce
    },
    addEventListener: (_: string, listener: () => void) => media.listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => media.listeners.delete(listener),
  })) as unknown as typeof window.matchMedia
  // Nothing is loaded here, which looks like a picture that failed.
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(false)
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const image: SystemBackground = {
  ...BACKGROUND_DEFAULTS,
  image: 'large.webp',
  small: 'small.webp',
  video: null,
  x: 20,
}
const video = { ...image, video: 'film.mp4' }
const backdrop = (background: SystemBackground | null) => (
  <ShellBackdrop systemAccent={DEFAULT_ACCENT} background={background} />
)
const own = () => document.querySelector('[data-custom-background]')
const film = () => document.querySelector('video')
const motif = () => document.querySelector('svg')

it('keeps the drawn background without an own one', () => {
  render(backdrop(null))
  expect(own()).toBeNull()
  expect(motif()).not.toBeNull()
})

it('shows an image in place of the motif and the glows, dimmed and blurred', () => {
  render(backdrop({ ...image, blur: 8 }))
  expect(motif()).toBeNull()
  expect(document.querySelector('img')!.getAttribute('src')).toBe(
    '/-/customization/background/large.webp',
  )
  expect(document.querySelector('source')!.getAttribute('srcset')).toContain('small.webp')
  expect(document.querySelector('img')!.style.objectPosition).toBe('20% 50%')
  expect(document.querySelector<HTMLElement>('[data-dim]')!.style.opacity).toBe('0.7')
  expect(document.querySelector('img')!.closest('div')!.style.filter).toBe('blur(8px)')
  expect(document.body.innerHTML).toContain('body::before{display:none}')
  expect(film()).toBeNull()
})

it('goes back to the drawn background when the picture is gone', () => {
  render(backdrop(image))
  fireEvent.error(document.querySelector('img')!)
  expect(own()).toBeNull()
  expect(motif()).not.toBeNull()
  expect(document.body.innerHTML).not.toContain('body::before')
})

it('starts with the picture and shows the video once it plays', () => {
  expect(renderToString(backdrop(video))).not.toContain('<video')
  render(backdrop(video))
  expect(document.querySelector('img')).not.toBeNull()
  expect(film()!).toMatchObject({ muted: true, loop: true, controls: false })
  expect(play).toHaveBeenCalled()
  expect(film()!.className).toContain('opacity-0')
  fireEvent(film()!, new Event('playing'))
  expect(film()!.className).not.toContain('opacity-0')
})

it('keeps the picture when the browser refuses to play', async () => {
  play.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
  render(backdrop(video))
  await act(async () => undefined)
  expect(film()!.className).toContain('opacity-0')
})

it('keeps the same video while pages and apps change', () => {
  const { rerender } = render(backdrop(video))
  const before = film()
  path.current = '/-/books'
  rerender(backdrop(video))
  expect(film()).toBe(before)
})

it('pauses while the tab is hidden', () => {
  render(backdrop(video))
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange'))
  expect(pause).toHaveBeenCalledTimes(1)
  hidden.mockReturnValue(false)
  play.mockClear()
  fireEvent(document, new Event('visibilitychange'))
  expect(play).toHaveBeenCalledTimes(1)
})

it('shows only the picture with reduced motion or a data saver', () => {
  media.reduce = true
  render(backdrop(video))
  expect(film()).toBeNull()
  expect(document.querySelector('img')).not.toBeNull()
  act(() => {
    media.reduce = false
    media.listeners.forEach((listener) => listener())
  })
  expect(film()).not.toBeNull()
  cleanup()
  Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true })
  render(backdrop(video))
  expect(film()).toBeNull()
  delete (navigator as { connection?: unknown }).connection
  expect(screen.queryByRole('img')).toBeNull() // decorative
})
