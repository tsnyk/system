// @vitest-environment happy-dom
import { expect, it } from 'vitest'

import { pickBackground } from '@/system/background/upload'

const file = (name: string, type: string, mb: number) => {
  const picked = new File(['x'], name, { type })
  Object.defineProperty(picked, 'size', { value: mb * 1024 * 1024 })
  return picked
}

it('refuses files above the limits before anything is sent', async () => {
  await expect(pickBackground(file('a.mp4', 'video/mp4', 120))).rejects.toThrow(
    'This video is too large (120 MB). The limit is 95 MB.',
  )
  await expect(pickBackground(file('a.MOV', '', 96))).rejects.toThrow('This video is too large')
  await expect(pickBackground(file('a.png', 'image/png', 41))).rejects.toThrow('The limit is 40 MB')
  await expect(pickBackground(file('a.png', 'image/png', 0))).rejects.toThrow('empty')
})
