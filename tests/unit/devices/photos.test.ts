import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { detectPhotoType, PhotoError, processPhoto } from '@/apps/devices/photos'

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: '#336699' } }).png().toBuffer()

describe('device photos', () => {
  it('turns a photo into a WebP of at most 1200 pixels a side', async () => {
    const photo = await processPhoto(await png(2400, 1200))
    expect(detectPhotoType(photo.data)).toBe('webp')
    expect(photo).toMatchObject({ width: 1200, height: 600 })
  })

  it('keeps small photos at their size', async () => {
    expect(await processPhoto(await png(40, 30))).toMatchObject({ width: 40, height: 30 })
  })

  it('refuses what is not a photo, empty or damaged', async () => {
    await expect(processPhoto(Buffer.alloc(0))).rejects.toBeInstanceOf(PhotoError)
    await expect(processPhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toThrow(
      'Use a JPEG',
    )
    const broken = Buffer.concat([(await png(40, 30)).subarray(0, 40), Buffer.alloc(40)])
    await expect(processPhoto(broken)).rejects.toThrow('damaged')
  })
})
