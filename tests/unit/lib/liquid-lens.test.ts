import { expect, it } from 'vitest'

import { lensBand, lensMap } from '@/lib/liquid-lens'

it('draws a map as large as the glass, with a flat middle inside it', () => {
  const size = { width: 300, height: 56, radius: 9999 }
  const svg = decodeURIComponent(lensMap(size).replace('data:image/svg+xml,', ''))
  expect(svg).toContain('width="300" height="56"')
  expect(svg).toContain(`width="${300 - lensBand(size)}"`)
  // Half the height at most, less the band.
  expect(svg).toContain(`rx="${28 - lensBand(size) / 2}"`)
})

it('leaves a middle on small glass', () => {
  expect(lensBand({ width: 40, height: 40, radius: 20 })).toBeLessThan(20)
})
