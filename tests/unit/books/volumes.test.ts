import { expect, it } from 'vitest'

import { summarizeVolumes, volumeLabel } from '@/apps/books/volumes'

it.each([
  [['1', '2', '3', '5'], '1–3, 5', '4'],
  [['10', '2', '1', '1', '02'], '1–2, 10', '3–9'],
  [['3', '4'], '3–4', ''], // nothing is said about volumes before the first
  [['1', '1.5', '3', 'พิเศษ', 'พิเศษ'], '1, 3, 1.5, พิเศษ', '2'],
  [['1.5', '3.5'], '1.5, 3.5', ''],
  [['1-3', '4', '6'], '1–4, 6', '5'],
  [['１', ' 2 ', ''], '1–2', ''],
  [['1', '999999'], '1, 999999', '2–999998'],
  [[], '', ''],
])('%j', (volumes, owned, missing) => expect(summarizeVolumes(volumes)).toEqual({ owned, missing }))

it('labels a volume', () => {
  expect(volumeLabel('3')).toBe('Vol. 3')
  expect(volumeLabel('พิเศษ')).toBe('พิเศษ')
})
