import { describe, expect, it } from 'vitest'

import { itemCreateSchema, itemListSchema, itemPatchSchema } from '@/apps/items/schema'

const FILE = '0b0f1c2e-1111-4222-8333-444455556666.webp'
const valid = (input: object) => itemCreateSchema.safeParse({ name: 'A', ...input }).success

describe('item input', () => {
  it('cleans up what people type', () => {
    expect(
      itemCreateSchema.parse({
        name: '  Hoshino keychain ',
        series: ' ',
        price: '',
        purchasedOn: '',
        currency: 'jpy',
        characters: ['Hoshino', ' Hoshino', ''],
        tags: null,
      }),
    ).toEqual({
      name: 'Hoshino keychain',
      series: null,
      price: null,
      purchasedOn: null,
      currency: 'JPY',
      characters: ['Hoshino'],
      tags: [],
    })
  })

  it('accepts only exact decimal prices', () => {
    for (const price of ['0', '350', '350.5', '9999999999.99']) expect(valid({ price })).toBe(true)
    for (const price of ['-1', '1,200', '1.234', '1e5', 'NaN', '10000000000', 350]) {
      expect(valid({ price }), String(price)).toBe(false)
    }
  })

  it('accepts only real dates and web links', () => {
    expect(valid({ purchasedOn: '2024-02-29' })).toBe(true)
    for (const purchasedOn of ['2023-02-29', '0000-01-01', '29/02/2024']) {
      expect(valid({ purchasedOn }), purchasedOn).toBe(false)
    }
    expect(valid({ storeUrl: 'https://www.animatebkk.com/p/1' })).toBe(true)
    for (const storeUrl of ['javascript:alert(1)', 'animatebkk.com', 'https:///']) {
      expect(valid({ storeUrl }), storeUrl).toBe(false)
    }
  })

  it('accepts only generated image names, each once', () => {
    expect(valid({ images: [FILE] })).toBe(true)
    for (const images of [[FILE, FILE], ['../.env'], [`../${FILE}`], [`${FILE}\n`]]) {
      expect(valid({ images })).toBe(false)
    }
  })

  it('leaves absent fields of a patch alone and rejects an empty or unknown one', () => {
    expect(itemPatchSchema.parse({ quantity: 2 })).toEqual({ quantity: 2 })
    expect(itemPatchSchema.parse({ brand: null })).toEqual({ brand: null })
    for (const patch of [{}, { id: 3 }, { name: '' }, { quantity: 0 }]) {
      expect(itemPatchSchema.safeParse(patch).success).toBe(false)
    }
  })

  it('treats blank filters as no filter', () => {
    expect(itemListSchema.parse({ category: '', series: '', page: '2' })).toEqual({
      q: '',
      sort: 'recent',
      page: 2,
      limit: 48,
    })
    expect(itemListSchema.safeParse({ category: 'car' }).success).toBe(false)
  })
})
