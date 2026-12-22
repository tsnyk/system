import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { IconError, processIcon } from '@/system/icon-image'

const svg = (width: number, height: number) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="red"/></svg>`,
  )

describe('icons', () => {
  it('become square PNGs, with clear edges where the picture is not square', async () => {
    const wide = await sharp(svg(200, 100)).jpeg().toBuffer()
    const icon = sharp(await processIcon(wide, 512))
    expect(await icon.metadata()).toMatchObject({ format: 'png', width: 512, height: 512 })
    const { data } = await icon.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    expect(data[3]).toBe(0) // top left corner
    expect(data[(256 * 512 + 256) * 4 + 3]).toBe(255) // middle
  })

  it('accept SVG, also tiny ones', async () => {
    const icon = await sharp(await processIcon(svg(16, 16), 512)).metadata()
    expect(icon).toMatchObject({ format: 'png', width: 512 })
  })

  it('refuse anything else', async () => {
    await expect(processIcon(Buffer.from('<html></html>'), 96)).rejects.toThrow(IconError)
    await expect(processIcon(Buffer.alloc(6 * 1024 * 1024), 96)).rejects.toThrow(/5 MB/)
  })
})
