import { chmod, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { GET } from '@/app/(shell)/-/customization/background/[file]/route'
import { PUT } from '@/app/(shell)/-/customization/background/route'
import {
  backgroundFolderProblem,
  detectVideoType,
  storeBackgroundImage,
  storeBackgroundVideo,
  removeBackgroundFiles,
  sweepBackgrounds,
} from '@/system/background/files'

const env = vi.hoisted(() => ({ BACKGROUND_DIR: '', PUBLIC_SERVER_URL: 'https://system.test' }))
vi.mock('@/lib/env', () => ({ getEnv: () => env }))
const session = vi.hoisted(() => ({ status: 'ok' }))
vi.mock('@/auth/session', () => ({ getSession: async () => session }))

const root = await mkdtemp(path.join(tmpdir(), 'background-unit-'))
afterAll(() => rm(root, { recursive: true, force: true }))
beforeEach(async () => {
  session.status = 'ok'
  env.BACKGROUND_DIR = await mkdtemp(path.join(root, 'dir-'))
})
const files = () => readdir(env.BACKGROUND_DIR)

const bytes = (text: string) => Buffer.from(text.padEnd(64, '\0'), 'latin1')
const MP4 = bytes('\0\0\0\x20ftypisom\0\0\x02\0isomiso2avc1mp41')
const MOV = bytes('\0\0\0\x14ftypqt  \0\0\x02\0qt  ')
const WEBM = bytes(
  '\x1aE\xdf\xa3\x9fB\x86\x81\x01B\xf7\x81\x01B\xf2\x81\x04B\xf3\x81\x08B\x82\x84webm',
)
const MKV = bytes(
  '\x1aE\xdf\xa3\xa3B\x86\x81\x01B\xf7\x81\x01B\xf2\x81\x04B\xf3\x81\x08B\x82\x88matroska',
)
const HEIC = bytes('\0\0\0\x18ftypheic\0\0\0\0mif1heic')

async function* chunks(...parts: Uint8Array[]) {
  yield* parts
}
const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#385' } })

describe('videos', () => {
  it('knows them by their content', () => {
    expect(detectVideoType(MP4)).toBe('mp4')
    expect(detectVideoType(MOV)).toBe('mp4')
    expect(detectVideoType(WEBM)).toBe('webm')
    for (const other of [
      MKV,
      HEIC,
      bytes('<html>'),
      bytes('RIFF\0\0\0\0AVI '),
      Buffer.from('ftyp'),
    ])
      expect(detectVideoType(other)).toBeNull()
  })

  it('stores one that comes in small pieces, under a random name', async () => {
    const file = await storeBackgroundVideo(chunks(MP4.subarray(0, 3), MP4.subarray(3)))
    expect(file).toMatch(/^[0-9a-f-]{36}\.mp4$/)
    expect(await files()).toEqual([file])
  })

  it('leaves nothing behind when it is something else or too large', async () => {
    await expect(storeBackgroundVideo(chunks(bytes('#!/bin/sh')))).rejects.toThrow('MP4 or WebM')
    async function* endless() {
      yield MP4
      for (;;) yield new Uint8Array(8 * 1024 * 1024)
    }
    await expect(storeBackgroundVideo(endless())).rejects.toMatchObject({
      status: 413,
      message: expect.stringContaining('95 MB'),
    })
    expect(await files()).toEqual([])
  })
})

describe('images', { timeout: 60_000 }, () => {
  it('turns them upright, shrinks them, removes metadata, and makes a smaller one', async () => {
    const data = await photo(5000, 2500)
      .withExif({ IFD3: { GPSLatitudeRef: 'N' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
    const stored = await storeBackgroundImage(chunks(data))
    expect((await files()).sort()).toEqual([stored.image, stored.small].sort())
    const metadata = (file: string) => sharp(path.join(env.BACKGROUND_DIR, file)).metadata()
    const large = await metadata(stored.image)
    expect(large).toMatchObject({ format: 'webp', width: 1920, height: 3840 })
    expect(large.exif).toBeUndefined()
    expect(await metadata(stored.small)).toMatchObject({ width: 1400, height: 2800 })
  })

  it('refuses what is not a picture', async () => {
    await expect(storeBackgroundImage(chunks(MP4))).rejects.toThrow('Use a JPEG')
    await expect(storeBackgroundImage(chunks(bytes('<svg/>')))).rejects.toThrow('Use a JPEG')
    await expect(storeBackgroundImage(chunks(HEIC))).rejects.toThrow('HEIC')
    expect(await files()).toEqual([])
  })
})

describe('the folder', () => {
  it('is made when it is missing, and a problem is put into words', async () => {
    env.BACKGROUND_DIR = path.join(env.BACKGROUND_DIR, 'new')
    expect(await backgroundFolderProblem()).toBeNull()
    await writeFile(path.join(env.BACKGROUND_DIR, 'file'), '')
    env.BACKGROUND_DIR = path.join(env.BACKGROUND_DIR, 'file', 'below')
    expect(await backgroundFolderProblem()).toContain('cannot be written to')
  })

  it.skipIf(process.getuid?.() === 0)('says so when it is read-only', async () => {
    await chmod(env.BACKGROUND_DIR, 0o500)
    await expect(storeBackgroundVideo(chunks(MP4))).rejects.toMatchObject({
      status: 500,
      message: expect.stringContaining('cannot be written to'),
    })
    await chmod(env.BACKGROUND_DIR, 0o700)
  })

  it('loses unsaved files after a day and deleted ones at once, but nothing else', async () => {
    const name = (n: number, type = 'webp') => `0b0f1c2e-1111-4222-8333-44445555666${n}.${type}`
    const all = [name(0), name(1), name(2, 'mp4'), name(3), name(4), name(5, 'tmp'), 'notes.txt']
    for (const file of all) await writeFile(path.join(env.BACKGROUND_DIR, file), 'x')
    const old = new Date(Date.now() - 25 * 60 * 60_000)
    for (const file of [name(0), name(4), name(5, 'tmp'), 'notes.txt'])
      await utimes(path.join(env.BACKGROUND_DIR, file), old, old)
    await sweepBackgrounds([
      { image: name(0), small: name(1), video: null },
      { image: name(8), small: name(9), video: null },
    ])
    expect((await files()).sort()).toEqual(
      [name(0), name(1), name(2, 'mp4'), name(3), 'notes.txt'].sort(),
    )
    await removeBackgroundFiles({ image: name(7), small: name(7), video: name(2, 'mp4') })
    expect((await files()).sort()).toEqual([name(0), name(1), name(3), 'notes.txt'].sort())
  })
})

describe('routes', () => {
  const put = (kind: string, body: BodyInit | null, origin = 'https://system.test') =>
    PUT(
      new Request(`https://system.test/-/customization/background?kind=${kind}`, {
        method: 'PUT',
        headers: { origin },
        body,
        duplex: 'half',
      } as RequestInit),
    )
  const get = (file: string, headers: Record<string, string> = {}) =>
    GET(new Request('https://system.test/', { headers }), { params: Promise.resolve({ file }) })

  it('stores for signed-in users of this site only', async () => {
    session.status = 'signed-out'
    expect((await put('video', new Uint8Array(MP4))).status).toBe(401)
    session.status = 'ok'
    expect((await put('video', new Uint8Array(MP4), 'https://evil.test')).status).toBe(403)
    expect((await put('script', new Uint8Array(MP4))).status).toBe(400)
    expect((await put('video', null)).status).toBe(400)
    const refused = await put('video', 'text')
    expect(refused.status).toBe(400)
    expect(await refused.json()).toEqual({ ok: false, error: 'Use an MP4 or WebM video.' })
    expect(await files()).toEqual([])
  })

  it('serves ranges, with strong caching, only with a session', async () => {
    const { files: stored } = await (await put('video', new Uint8Array(MP4))).json()
    const whole = await get(stored.video)
    expect(whole.status).toBe(200)
    expect(whole.headers.get('content-type')).toBe('video/mp4')
    expect(whole.headers.get('accept-ranges')).toBe('bytes')
    expect(whole.headers.get('cache-control')).toBe('private, max-age=31536000, immutable')
    expect(whole.headers.get('x-content-type-options')).toBe('nosniff')
    expect(Buffer.from(await whole.arrayBuffer())).toEqual(MP4)

    const part = await get(stored.video, { range: 'bytes=4-7' })
    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe(`bytes 4-7/${MP4.length}`)
    expect(await part.text()).toBe('ftyp')
    expect((await get(stored.video, { range: 'bytes=999-' })).status).toBe(416)

    for (const name of [
      '../../etc/passwd',
      'notes.txt',
      '1b0f1c2e-1111-4222-8333-444455556666.mp4',
    ])
      expect((await get(name)).status).toBe(404)
    session.status = 'signed-out'
    expect((await get(stored.video)).status).toBe(401)
    session.status = 'not-allowed'
    expect((await get(stored.video)).status).toBe(403)
  })
})
