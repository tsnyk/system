// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { CustomizationForm } from '@/system/customization-form'
import { parseAccentHue } from '@/system/limits'

const save = vi.hoisted(() => vi.fn(async (_form: FormData) => ({ ok: true })))
vi.mock('@/system/actions', () => ({ saveBrandingAction: save }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

vi.setConfig({ testTimeout: 60_000 })
afterEach(() => {
  cleanup()
  save.mockClear()
})

const show = (accentHue: number) =>
  render(
    <CustomizationForm
      branding={{ name: 'System', hasName: false, iconUrl: null, faviconUrl: null, accentHue }}
    />,
  )
const previewHue = () =>
  screen.getByRole('group', { name: 'Preview' }).style.getPropertyValue('--accent-hue')
const saveButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' })
const sent = async () => {
  fireEvent.click(saveButton())
  await waitFor(() => expect(save).toHaveBeenCalled())
  return save.mock.lastCall![0].get('accentHue')
}

it('previews a swatch or any other hue before it is saved', async () => {
  show(285)
  expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Violet' }).checked).toBe(true)
  expect(saveButton().disabled).toBe(true)

  fireEvent.click(screen.getByRole('radio', { name: 'Green' }))
  expect(previewHue()).toBe('150')

  fireEvent.change(screen.getByRole('slider', { name: 'Hue' }), { target: { value: '100' } })
  expect(previewHue()).toBe('100')
  expect(await sent()).toBe('100')
})

it('goes back to the built-in colour', async () => {
  show(150)
  fireEvent.click(screen.getByRole('button', { name: /Use default\s*Colour/ }))
  expect(previewHue()).toBe('285')
  expect(await sent()).toBe('default')
})

it('takes only whole numbers from 0 to 359, "default" or nothing', () => {
  expect(parseAccentHue('0')).toBe(0)
  expect(parseAccentHue('359')).toBe(359)
  expect(parseAccentHue('default')).toBeNull()
  expect(parseAccentHue(null)).toBeUndefined()
  for (const bad of ['', '360', '-1', '1.5', '1e2', ' 5', '5}body{', new File([], 'x')]) {
    expect(parseAccentHue(bad)).toBe(false)
  }
})
