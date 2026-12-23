// @vitest-environment happy-dom
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createItemAction, updateItemAction } from '@/apps/items/actions'
import { ItemWishForm } from '@/apps/items/components/item-wish-form'
import type { Item } from '@/apps/items/types'

vi.setConfig({ testTimeout: 120_000 })
configure({ asyncUtilTimeout: 20_000 })

vi.mock('@/apps/items/actions', () => ({ createItemAction: vi.fn(), updateItemAction: vi.fn() }))

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const onDone = vi.fn()

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset())
  for (const action of [createItemAction, updateItemAction])
    vi.mocked(action)
      .mockReset()
      .mockResolvedValue({ ok: true, data: { id: 7 } as Item })
  onDone.mockReset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label)
const fill = (label: RegExp, value: string) => fireEvent.change(field(label), { target: { value } })
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add to wishlist' }))

it('adds an item with the status "wishlist"', async () => {
  render(<ItemWishForm onDone={onDone} />)
  add()
  expect(await screen.findByText('Give the item a name.')).toBeTruthy()
  expect(document.activeElement).toBe(field(/^Name/))

  fill(/^Name/, 'Plush')
  fill(/^Price/, '1,290')
  fill(/^Quantity/, '2')
  fill(/^Product page/, 'shop.example/plush')
  add()
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  expect(vi.mocked(createItemAction).mock.calls).toHaveLength(1)
  expect(vi.mocked(createItemAction).mock.calls[0][0]).toMatchObject({
    name: 'Plush',
    status: 'wishlist',
    price: '1290',
    currency: 'THB',
    quantity: 2,
    storeUrl: 'https://shop.example/plush',
    purchasedOn: null,
    images: [],
  })
  expect(fetchMock).not.toHaveBeenCalled()
})

it('changes only the fields it shows', async () => {
  render(<ItemWishForm item={wish} onDone={onDone} />)
  expect(screen.getByRole('button', { name: 'All details' }).getAttribute('href')).toBe(
    '/-/items/3/edit',
  )
  fill(/^Notes/, 'gift')
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  expect(vi.mocked(updateItemAction).mock.calls).toEqual([
    [
      3,
      {
        name: 'Saved',
        category: 'badge',
        series: null,
        price: '20.00',
        currency: 'JPY',
        quantity: 1,
        storeUrl: null,
        releaseOn: null,
        notes: 'gift',
        images: ['1.webp'],
      },
    ],
  ])
})

it('keeps the entries when saving fails', async () => {
  vi.mocked(createItemAction).mockResolvedValue({ ok: false, error: 'Something went wrong.' })
  render(<ItemWishForm onDone={onDone} />)
  fill(/^Name/, 'Plush')
  add()
  expect(await screen.findByText('Something went wrong.')).toBeTruthy()
  expect(field(/^Name/).value).toBe('Plush')
  expect(onDone).not.toHaveBeenCalled()
})

it('reads a product page only when asked, and keeps what was typed', async () => {
  fetchMock.mockResolvedValue(
    Response.json({
      ok: true,
      data: {
        barcode: null,
        products: [
          { name: 'Shop name', series: 'Haikyu', price: '350.00', currency: 'THB', brand: 'Maker' },
        ],
        sources: [],
        existing: null,
      },
    }),
  )
  render(<ItemWishForm onDone={onDone} />)
  fill(/^Name/, 'My name')
  fill(/^Product page/, 'https://shop.example/x')
  expect(screen.queryByRole('button', { name: 'Get details' })).toBeNull()
  fill(/^Product page/, 'https://animatebkk-online.com/product/x')
  expect(fetchMock).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Get details' })))
  await waitFor(() => expect(field(/^Series/).value).toBe('Haikyu'))
  expect(field(/^Name/).value).toBe('My name')
  expect(field(/^Price/).value).toBe('350.00')
  expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toMatchObject({
    url: 'https://animatebkk-online.com/product/x',
  })
  add()
  await waitFor(() => expect(onDone).toHaveBeenCalled())
  expect(vi.mocked(createItemAction).mock.calls[0][0]).toMatchObject({ brand: 'Maker' })
})

const wish: Item = {
  id: 3,
  name: 'Saved',
  category: 'badge',
  status: 'wishlist',
  series: null,
  characters: ['Mika'],
  brand: 'Maker',
  store: null,
  storeUrl: null,
  orderNumber: null,
  quantity: 1,
  price: '20.00',
  currency: 'JPY',
  purchasedOn: null,
  releaseOn: null,
  condition: null,
  location: null,
  barcode: null,
  tags: [],
  notes: null,
  images: [{ file: '1.webp', width: 1, height: 1 }],
  createdAt: '',
  updatedAt: '',
}
