// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import {
  accentFromHex,
  accentToHex,
  accentVars,
  DEFAULT_ACCENT,
  type Accent,
} from '@/system/accent'
import { CustomizationForm } from '@/system/components/customization-form'

const save = vi.hoisted(() => vi.fn(async (_form: FormData) => ({ ok: true })))
vi.mock('@/system/actions', () => ({ saveBrandingAction: save }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => {
  cleanup()
  save.mockClear()
})

const branding = (accent: Accent) => ({
  name: 'System',
  hasName: false,
  iconUrl: null,
  faviconUrl: null,
  accent,
  accentChosen: accent !== DEFAULT_ACCENT,
})
const show = (accent: Accent) => render(<CustomizationForm branding={branding(accent)} />)
const expectPreview = (accent: Accent) => {
  const { style } = screen.getByRole('group', { name: 'Preview' })
  for (const name of ['--accent-hue', '--accent-light', '--accent-dark'] as const) {
    expect(style.getPropertyValue(name)).toBe(String(accentVars(accent)[name]))
  }
}
const swatch = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name })
const hexBox = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Hex code' })
const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' })
const sent = async () => {
  fireEvent.click(saveButton())
  await waitFor(() => expect(save).toHaveBeenCalled())
  return save.mock.lastCall![0].get('accentColour')
}

it('previews a swatch or any other colour before it is saved', async () => {
  show(DEFAULT_ACCENT)
  expect(swatch('Violet').checked).toBe(true)
  expect(saveButton().disabled).toBe(true)
  expectPreview(DEFAULT_ACCENT)
  expect(screen.getByText(/custom colour is used in all apps/)).toBeTruthy()

  fireEvent.click(swatch('Green'))
  const green = accentToHex({ hue: 150, hex: null })
  expect(hexBox().value).toBe(green)
  expectPreview(accentFromHex(green))

  fireEvent.change(hexBox(), { target: { value: '#3a7' } })
  expect(swatch('Green').checked).toBe(false)
  expectPreview(accentFromHex('#33aa77'))
  expect(await sent()).toBe('#33aa77')
})

it('goes back to the built-in colour', async () => {
  show(accentFromHex('#33aa77'))
  expect(hexBox().value).toBe('#33aa77')
  fireEvent.click(screen.getByRole('button', { name: /Use default\s*Colour/ }))
  expect(swatch('Violet').checked).toBe(true)
  expect(screen.queryByRole('button', { name: /Use default\s*Colour/ })).toBeNull()
  expectPreview(DEFAULT_ACCENT)
  expect(await sent()).toBe('default')
})

it('keeps an older saved hue until another colour is chosen', async () => {
  const saved = { hue: 100, hex: null }
  show(saved)
  expect(hexBox().value).toBe(accentToHex(saved))
  expectPreview(saved)
  expect(saveButton().disabled).toBe(true)

  // Saving something else leaves the colour out.
  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Home' } })
  expect(await sent()).toBeNull()
})

it('has nothing left to save once the saved colour comes back', () => {
  const { rerender } = show(DEFAULT_ACCENT)
  fireEvent.change(hexBox(), { target: { value: '#33aa77' } })
  expect(saveButton().disabled).toBe(false)
  rerender(<CustomizationForm branding={branding(accentFromHex('#33aa77'))} />)
  expect(saveButton().disabled).toBe(true)
})

it('mentions a colour that is shown darker or lighter, and only then', () => {
  show(DEFAULT_ACCENT)
  expect(screen.queryByText(/to stay readable/)).toBeNull()
  fireEvent.change(hexBox(), { target: { value: '#ffff00' } })
  expect(screen.getByText(/darker in light mode/)).toBeTruthy()
  fireEvent.change(hexBox(), { target: { value: '#000033' } })
  expect(screen.getByText(/lighter in dark mode/)).toBeTruthy()
  fireEvent.change(hexBox(), { target: { value: '#7a5cff' } })
  expect(screen.queryByText(/to stay readable/)).toBeNull()
})
