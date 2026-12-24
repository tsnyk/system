import { beforeEach, expect, it, vi } from 'vitest'

import { getSystemBranding } from '@/system/branding'

const query = vi.hoisted(() => vi.fn())
vi.mock('@/system/db', () => ({ getSystemPool: async () => ({ query }) }))

beforeEach(() => {
  delete (globalThis as { __systemBranding?: unknown }).__systemBranding
})
const stored = async (row: { accent_color?: string; accent_hue?: number }) => {
  const rows = [{ name: null, icon: null, favicon: null, accent_color: null, accent_hue: null }]
  query.mockResolvedValue({ rows: rows.map((empty) => ({ ...empty, ...row })) })
  const { accent, accentChosen } = await getSystemBranding()
  return { accent, accentChosen }
}

it('has nothing chosen at first', async () => {
  const builtIn = { hue: 285, hex: null }
  expect(await stored({})).toEqual({ accent: builtIn, accentChosen: false })
})

it('counts an exact colour as chosen', async () => {
  expect(await stored({ accent_color: '#3b82f6' })).toEqual({
    accent: { hue: 260, hex: '#3b82f6' },
    accentChosen: true,
  })
})

it.each([150, 0, 285])('counts the older hue %i as chosen', async (hue) => {
  expect(await stored({ accent_hue: hue })).toEqual({
    accent: { hue, hex: null },
    accentChosen: true,
  })
})

it('uses the built-in colour without a database', async () => {
  const log = vi.spyOn(console, 'error').mockReturnValue()
  query.mockRejectedValue(new Error('down'))
  expect(await getSystemBranding()).toMatchObject({ accentChosen: false })
  log.mockRestore()
})
