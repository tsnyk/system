import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { crc32 } from 'node:zlib'

import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import { detectImageType, openImage, processImage } from '@/apps/items/images'

const env = vi.hoisted(() => ({ ITEMS_DIR: '' }))
vi.mock('@/lib/env', () => ({ getEnv: () => env }))

const photo = (width = 40, height = 20) =>
  sharp({ create: { width, height, channels: 3, background: '#c33' } })

describe('processImage', { timeout: 30_000 }, () => {
  it('reads every accepted format by content', async () => {
    for (const type of ['jpeg', 'png', 'webp', 'avif', 'gif'] as const) {
      const data = await photo().toFormat(type).toBuffer()
      expect(detectImageType(data), type).toBe(type)
      const result = await processImage(data)
      expect(result, type).toMatchObject({ width: 40, height: 20 })
      expect((await sharp(result.data).metadata()).format).toBe('webp')
    }
  })

  it('turns photos upright, shrinks them and removes metadata', async () => {
    const data = await photo(2000, 1000)
      .withExif({ IFD0: { Make: 'Phone' }, IFD3: { GPSLatitudeRef: 'N' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer()
    expect((await sharp(data).metadata()).exif).toBeDefined()
    const result = await processImage(data)
    expect(result).toMatchObject({ width: 800, height: 1600 })
    const metadata = await sharp(result.data).metadata()
    expect(metadata.exif).toBeUndefined()
    expect(metadata.orientation).toBeUndefined()
  })

  it('keeps only the first frame of an animation', async () => {
    const frames = Buffer.concat([Buffer.alloc(300, 0), Buffer.alloc(300, 255)])
    const gif = await sharp(frames, { raw: { width: 10, height: 20, channels: 3, pageHeight: 10 } })
      .gif()
      .toBuffer()
    expect((await sharp(gif).metadata()).pages).toBe(2)
    expect(await processImage(gif)).toMatchObject({ width: 10, height: 10 })
  })

  it('explains what is wrong with a file', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')
    await expect(processImage(svg)).rejects.toThrow('Use a JPEG')
    const heic = Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic' + '\0'.repeat(40), 'latin1')
    await expect(processImage(heic)).rejects.toThrow('HEIC')
    const jpeg = await photo(400, 400).jpeg().toBuffer()
    await expect(processImage(jpeg.subarray(0, 300))).rejects.toThrow('damaged')
    await expect(processImage(Buffer.alloc(15 * 1024 * 1024 + 1))).rejects.toThrow('15 MB')
    // A small file that claims to be 10,000 x 6,500.
    const huge = await photo().png().toBuffer()
    huge.writeUInt32BE(10_000, 16)
    huge.writeUInt32BE(6_500, 20)
    huge.writeUInt32BE(crc32(huge.subarray(12, 29)), 29)
    await expect(processImage(huge)).rejects.toThrow('64 megapixels')
  })
})

describe('openImage', () => {
  it('opens generated names only', async () => {
    env.ITEMS_DIR = await mkdtemp(path.join(tmpdir(), 'items-unit-'))
    const file = '0b0f1c2e-1111-4222-8333-444455556666.webp'
    await writeFile(path.join(env.ITEMS_DIR, file), 'image')
    await writeFile(path.join(env.ITEMS_DIR, 'secret.webp'), 'secret')
    expect(await openImage(file)).toEqual({ data: Buffer.from('image'), type: 'image/webp' })
    expect(await openImage('1b0f1c2e-1111-4222-8333-444455556666.webp')).toBeNull()
    for (const name of ['secret.webp', `../${path.basename(env.ITEMS_DIR)}/${file}`, `${file}\0`]) {
      expect(await openImage(name)).toBeNull()
    }
  })
})
