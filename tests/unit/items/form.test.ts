import { describe, expect, it } from 'vitest'

import {
  buildItemInput,
  emptyForm,
  formFromItem,
  nextForm,
  type ItemForm,
} from '@/apps/items/form'
import { itemsHref } from '@/apps/items/items-href'
import { formatDay, formatMoney, httpUrl } from '@/apps/items/labels'
import { itemCreateSchema, itemPatchSchema } from '@/apps/items/schema'
import type { Item } from '@/apps/items/types'
import { typeIntoList } from '@/lib/list-value'

const build = (over: Partial<ItemForm>) => {
  const result = buildItemInput({ ...emptyForm(), name: 'Keychain', ...over })
  if (!result.ok) throw new Error(result.error)
  return result.input
}
const failure = (over: Partial<ItemForm>) =>
  buildItemInput({ ...emptyForm(), name: 'Keychain', ...over })

const item: Item = {
  id: 1,
  name: 'Hoshino acrylic stand',
  category: 'acrylic_stand',
  status: 'preordered',
  series: 'Blue Archive',
  characters: ['Takanashi, Hoshino'],
  brand: null,
  store: 'animate Bangkok',
  storeUrl: 'https://www.animatebkk.com/item/1',
  orderNumber: 'A-1',
  quantity: 2,
  price: '350.00',
  currency: 'THB',
  purchasedOn: '2026-01-01',
  releaseOn: '2026-03-31',
  condition: 'sealed',
  location: null,
  barcode: null,
  tags: ['gift'],
  notes: 'a\nb',
  images: [],
  createdAt: '',
  updatedAt: '',
}

describe('building the item', () => {
  it('needs only a name, and the schema accepts it', () => {
    const input = build({ name: '  พวงกุญแจ ' })
    expect(input).toMatchObject({ name: 'พวงกุญแจ', price: null, series: null, quantity: 1 })
    expect(input).not.toHaveProperty('category')
    expect(itemCreateSchema.safeParse(input).success).toBe(true)
    expect(failure({ name: ' ' })).toMatchObject({ ok: false, field: 'name' })
  })

  it('leaves a saved item as it is when nothing was changed', () => {
    const result = buildItemInput(formFromItem(item))
    if (!result.ok) throw new Error(result.error)
    expect(item).toMatchObject(result.input)
    expect(itemPatchSchema.safeParse(result.input).success).toBe(true)
  })

  it.each([
    ['350', '350'],
    ['1,290.50', '1290.50'],
    ['1,234,567', '1234567'],
    [' 0 ', '0'],
  ])('reads the price %j', (typed, price) => expect(build({ price: typed }).price).toBe(price))

  it.each(['12,50', '1.234,00', '-5', '350 baht', '1.234', 'x'])('refuses the price %j', (price) =>
    expect(failure({ price })).toMatchObject({ ok: false, field: 'price' }),
  )

  it.each(['0', '', '1.5', '-1', '1e3'])('refuses the quantity %j', (quantity) =>
    expect(failure({ quantity })).toMatchObject({ ok: false, field: 'quantity' }),
  )

  it('accepts only web addresses as product page', () => {
    expect(build({ storeUrl: 'animatebkk.com/p/1' }).storeUrl).toBe('https://animatebkk.com/p/1')
    expect(build({ storeUrl: '' }).storeUrl).toBeNull()
    expect(failure({ storeUrl: 'javascript:alert(1)' })).toMatchObject({ field: 'storeUrl' })
  })

  it('saves text that was not turned into a list entry yet', () => {
    const characters = { items: ['Hoshino'], draft: ' Shiroko ' }
    expect(build({ characters }).characters).toEqual(['Hoshino', 'Shiroko'])
    expect(build({ characters: { items: ['Hoshino'], draft: 'hoshino' } }).characters).toEqual([
      'Hoshino',
    ])
  })
})

it('a comma ends a list entry', () => {
  expect(typeIntoList({ items: ['A'], draft: 'B' }, 'B, a, C')).toEqual({
    items: ['A', 'B'],
    draft: ' C',
  })
})

it('the next item keeps only what a haul has in common', () => {
  const kept = { store: 'S', series: 'X', purchasedOn: '2026-01-01', currency: 'JPY' }
  const next = nextForm({ ...emptyForm(), ...kept, name: 'A', price: '5', notes: 'n' })
  expect(next).toEqual({ ...emptyForm(), ...kept })
})

it('item list addresses leave out defaults and keep odd names intact', () => {
  expect(itemsHref({ q: '', sort: 'recent', page: 1 })).toBe('/-/items')
  const href = itemsHref({ series: 'A & B?', status: 'sold', sort: 'price', page: 2 })
  expect(Object.fromEntries(new URL(href, 'https://x.test').searchParams)).toEqual({
    series: 'A & B?',
    status: 'sold',
    sort: 'price',
    page: '2',
  })
})

describe('display', () => {
  it('shows a day as it was entered, whatever the time zone', () => {
    const before = process.env.TZ
    try {
      for (const zone of ['Asia/Bangkok', 'America/Los_Angeles']) {
        process.env.TZ = zone
        expect(formatDay('2026-03-01')).toBe('1 Mar 2026')
      }
    } finally {
      if (before === undefined) delete process.env.TZ
      else process.env.TZ = before
    }
  })

  it('formats money, and survives unknown currencies', () => {
    expect(formatMoney('1290.50', 'THB').replace(/\s/g, ' ')).toBe('THB 1,290.50')
    expect(formatMoney('5', '??')).toBe('?? 5')
  })

  it('links only to web pages', () => {
    expect(httpUrl('https://a.example/x')).toBe('https://a.example/x')
    expect(httpUrl('javascript:alert(1)')).toBeNull()
    expect(httpUrl('nonsense')).toBeNull()
  })
})
