import { readdir } from 'node:fs/promises'

import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'

import { GET } from '@/app/branding/[image]/route'
import { saveBackgroundAction, saveBrandingAction } from '@/system/actions'
import { storeBackgroundImage, storeBackgroundVideo } from '@/system/background-files'
import { getSystemBackground, getSystemBranding, saveSystemBranding } from '@/system/branding'
import { closeSystemPool, getSystemPool } from '@/system/db'

const session = vi.hoisted(() => ({ status: 'ok' }))
vi.mock('@/auth/session', () => ({ getSession: async () => session }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

beforeAll(async () => {
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS system CASCADE')
  await admin.end()
  await getSystemPool()
})
afterAll(closeSystemPool)

const image = async (color: string) => {
  const data = await sharp({ create: { width: 64, height: 64, channels: 3, background: color } })
    .png()
    .toBuffer()
  return new File([new Uint8Array(data)], 'icon.png', { type: 'image/png' })
}
const save = (fields: Record<string, string | File>) => {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  return saveBrandingAction(form)
}
const get = (name: string) =>
  GET(new Request('https://system.test/'), { params: Promise.resolve({ image: name }) })

describe('customization', () => {
  it('starts with the built-in look', async () => {
    expect(await getSystemBranding()).toEqual({
      name: 'System',
      hasName: false,
      iconUrl: null,
      faviconUrl: null,
      accent: { hue: 285, hex: null },
      accentChosen: false,
    })
    expect((await get('icon')).status).toBe(404)
  })

  it('stores name and icon; the icon is also the favicon until there is one', async () => {
    expect(await save({ name: '  My   home ', icon: await image('red') })).toEqual({ ok: true })
    const first = await getSystemBranding()
    expect(first).toMatchObject({ name: 'My home', hasName: true })
    expect(first.iconUrl).toMatch(/^\/branding\/icon\?v=\w{12}$/)
    expect(first.faviconUrl).toBe(first.iconUrl)
    const response = await get('icon')
    expect(response.headers.get('content-type')).toBe('image/png')

    await save({ name: 'My home', favicon: await image('blue') })
    const second = await getSystemBranding()
    expect(second.iconUrl).toBe(first.iconUrl) // left alone
    expect(second.faviconUrl).toMatch(/^\/branding\/favicon\?v=/)
  })

  it('goes back to the defaults', async () => {
    await save({ name: '', icon: 'default', favicon: 'default' })
    expect(await getSystemBranding()).toMatchObject({ name: 'System', iconUrl: null })
  })

  it('stores a colour, leaves it alone when absent, and goes back to the default', async () => {
    const accent = async () => (await getSystemBranding()).accent
    expect(await save({ name: '', accentColour: '#3B82F6' })).toEqual({ ok: true })
    const blue = await accent()
    expect(blue).toEqual({ hue: 260, hex: '#3b82f6' })
    await save({ name: '' })
    expect(await accent()).toEqual(blue)
    for (const wrong of ['', 'red', '1234', '#12345', '#000}body{', new File(['#000000'], 'a')]) {
      expect(await save({ name: '', accentColour: wrong })).toMatchObject({
        ok: false,
        error: expect.stringContaining('hex code'),
      })
    }
    expect(await accent()).toEqual(blue)
    await save({ name: '', accentColour: 'default' })
    expect(await accent()).toEqual({ hue: 285, hex: null })
  })

  it('keeps a hue saved before there was a free choice, until a colour is chosen', async () => {
    await saveSystemBranding({ accent_hue: 150 })
    expect((await getSystemBranding()).accent).toEqual({ hue: 150, hex: null })
    await save({ name: '' })
    expect((await getSystemBranding()).accent.hue).toBe(150)
    await save({ name: '', accentColour: '#808080' })
    expect((await getSystemBranding()).accent.hex).toBe('#808080')
    await save({ name: '', accentColour: 'default' }) // clears both
    expect((await getSystemBranding()).accent).toEqual({ hue: 285, hex: null })
  })

  it('refuses anything but #rrggbb in the database', async () => {
    await expect(saveSystemBranding({ accent_color: '#FFF' })).rejects.toThrow('check constraint')
  })

  it('refuses bad files, long names, unknown images and signed-out visitors', async () => {
    expect(await save({ name: 'x', icon: new File(['nope'], 'a.png') })).toMatchObject({
      ok: false,
    })
    expect(await save({ name: 'x'.repeat(41) })).toMatchObject({ ok: false })
    expect((await get('__proto__')).status).toBe(404)
    session.status = 'signed-out'
    expect(await save({ name: 'Hacked' })).toMatchObject({ ok: false })
    session.status = 'ok'
    expect((await getSystemBranding()).name).toBe('System')
  })
})

describe('background', () => {
  const files = async () => (await readdir(process.env.BACKGROUND_DIR!)).sort()
  const options = { dim: 60, blur: 4, x: 10, y: 90 }
  const uploadImage = async (color: string) =>
    storeBackgroundImage((await image(color)).stream() as unknown as AsyncIterable<Uint8Array>)
  const uploadVideo = () =>
    storeBackgroundVideo(
      (async function* () {
        yield Buffer.from('\0\0\0\x20ftypisom\0\0\x02\0isomiso2avc1mp41', 'latin1')
      })(),
    )

  it('starts with the built-in one', async () => {
    expect(await getSystemBackground()).toBeNull()
  })

  it('saves files and options, and removes the files they replace', async () => {
    const first = { ...(await uploadImage('red')), video: null, ...options }
    expect(await saveBackgroundAction(first)).toEqual({ ok: true })
    expect(await getSystemBackground()).toEqual(first)

    // Only the options: the files stay.
    expect(await saveBackgroundAction({ ...first, blur: 0 })).toEqual({ ok: true })
    expect(await files()).toEqual([first.image, first.small].sort())

    const second = { ...(await uploadImage('blue')), video: await uploadVideo(), ...options }
    expect(await saveBackgroundAction(second)).toEqual({ ok: true })
    expect(await getSystemBackground()).toEqual(second)
    expect(await files()).toEqual([second.image, second.small, second.video].sort())
    // The rest of the branding is untouched.
    await save({ name: 'Home' })
    expect(await getSystemBackground()).toEqual(second)
  })

  it('refuses files that are not there, wrong values and signed-out visitors', async () => {
    const before = (await getSystemBackground())!
    const missing = '0b0f1c2e-1111-4222-8333-444455556666.webp'
    for (const wrong of [
      { ...before, image: missing },
      { ...before, image: '../../etc/passwd' },
      { ...before, video: before.image },
      { ...before, dim: 96 },
      { ...before, x: -1 },
      { ...before, blur: '1' },
      'x',
    ]) {
      expect(await saveBackgroundAction(wrong)).toMatchObject({ ok: false })
    }
    session.status = 'signed-out'
    expect(await saveBackgroundAction(null)).toMatchObject({ ok: false })
    session.status = 'ok'
    expect(await getSystemBackground()).toEqual(before)
    expect(await files()).toHaveLength(3)
  })

  it('goes back to the built-in one and leaves no file', async () => {
    expect(await saveBackgroundAction(null)).toEqual({ ok: true })
    expect(await getSystemBackground()).toBeNull()
    expect(await files()).toEqual([])
  })
})
