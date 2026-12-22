// @vitest-environment happy-dom
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createItemAction } from '@/apps/items/actions'
import { ItemEditor } from '@/apps/items/components/item-editor'
import type { LookupProduct, LookupResponse } from '@/apps/items/lookup/types'
import type { Item } from '@/apps/items/types'
import { scanCamera } from '@/components/scanner/scan'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 120_000 })
configure({ asyncUtilTimeout: 20_000 })

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/apps/items/actions', () => ({ createItemAction: vi.fn(), updateItemAction: vi.fn() }))
vi.mock('@/components/scanner/scan', async (original) => ({
  ...(await original<typeof import('@/components/scanner/scan')>()),
  scanCamera: vi.fn(() => () => undefined),
}))

const CODE = '4582819850473'
const FACETS = { series: [], characters: [], brands: [], stores: [], locations: [], tags: [] }
const PRODUCT: LookupProduct = {
  source: 'animate_bangkok',
  sourceName: 'animate Bangkok',
  match: 'exact',
  name: 'Nendoroid Choso',
  series: 'Jujutsu Kaisen',
  characters: ['Choso'],
  category: 'figure',
  store: 'animate Bangkok',
  storeUrl: 'https://animatebkk-online.com/product/choso',
  price: '1036.00',
  currency: 'THB',
  photoUrl: 'https://animatebkk-online.com/wp-content/uploads/choso.jpg',
}

let answer: Partial<LookupResponse>
let photo: { file: string; width: number; height: number } | null
let calls: { url: string; body: Record<string, unknown> }[]
const lookups = () => calls.filter(({ url }) => url === '/-/items/lookup')

beforeEach(() => {
  localStorage.setItem('items-auto-use', 'true')
  localStorage.setItem('items-shop-photo', 'true')
  answer = { products: [PRODUCT] }
  photo = { file: 'shop.webp', width: 1, height: 1 }
  calls = []
  vi.mocked(scanCamera).mockClear()
  vi.mocked(createItemAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: 7 } as Item })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    calls.push({ url, body })
    const data = url.endsWith('/photo')
      ? { image: photo }
      : { barcode: body.barcode, products: [], sources: [], existing: null, ...answer }
    return Response.json({ ok: true, data })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const field = (label: RegExp | string) => screen.getByLabelText<HTMLInputElement>(label)
const fill = (label: RegExp | string, value: string) =>
  fireEvent.change(field(label), { target: { value } })
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const setup = () => render(<ItemEditor facets={FACETS} />)
const search = () => {
  fill('Barcode', CODE)
  click('Search')
}

it('searches only on request: not while typing, nor on the Enter of a hardware scanner', async () => {
  setup()
  fill('Barcode', CODE)
  fireEvent.keyDown(field('Barcode'), { key: 'Enter' })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Search' }))
  await act(async () => {})
  expect(calls).toEqual([])
})

it('does not search for a number with a wrong digit', () => {
  setup()
  fill('Barcode', '4582819850474')
  expect(screen.getByText(/A digit is wrong/)).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Search' }).disabled).toBe(true)
})

it('a scan fills in the form and the photo, but saves nothing by itself', async () => {
  setup()
  click('Scan')
  await screen.findByRole('dialog', { name: 'Scan the barcode' })
  act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(CODE))
  await waitFor(() => expect(field(/^Name/).value).toBe('Nendoroid Choso'))
  expect(lookups()).toHaveLength(1)
  expect(field(/^Price/).value).toBe('1036.00')
  expect(field(/^Store/).value).toBe('animate Bangkok')
  expect(await screen.findByRole('button', { name: 'Remove photo 1' })).toBeTruthy()
  expect(createItemAction).not.toHaveBeenCalled()

  click('Save item')
  await waitFor(() => expect(createItemAction).toHaveBeenCalledTimes(1))
  expect(vi.mocked(createItemAction).mock.calls[0][0]).toMatchObject({
    name: 'Nendoroid Choso',
    barcode: CODE,
    category: 'figure',
    series: 'Jujutsu Kaisen',
    characters: ['Choso'],
    price: '1036.00',
    storeUrl: PRODUCT.storeUrl,
    images: ['shop.webp'],
  })
})

it('with nothing found the barcode stays and the item is entered by hand', async () => {
  answer = { products: [] }
  setup()
  search()
  expect(await screen.findByText(/Not found/)).toBeTruthy()
  expect(field('Barcode').value).toBe(CODE)
  expect(screen.getByRole('link', { name: /Suruga-ya/ }).getAttribute('href')).toContain(CODE)
  fill(/^Name/, 'By hand')
  click('Save item')
  await waitFor(() => expect(createItemAction).toHaveBeenCalledTimes(1))
  expect(vi.mocked(createItemAction).mock.calls[0][0]).toMatchObject({
    name: 'By hand',
    barcode: CODE,
  })
})

it('asks before replacing what was typed', async () => {
  setup()
  fill(/^Name/, 'Mine')
  search()
  await screen.findByRole('alertdialog')
  expect(field(/^Name/).value).toBe('Mine')
  click('Keep mine')
  await waitFor(() => expect(field(/^Series/).value).toBe('Jujutsu Kaisen'))
  expect(field(/^Name/).value).toBe('Mine')
})

it('leaves similar results to the user', async () => {
  answer = { products: [{ ...PRODUCT, match: 'similar' }] }
  setup()
  search()
  expect(await screen.findByText('Similar')).toBeTruthy()
  expect(field(/^Name/).value).toBe('')
  click('Use')
  await waitFor(() => expect(field(/^Name/).value).toBe('Nendoroid Choso'))
})

it('waits for "Use" with auto-use off, and leaves out the photo when that is off', async () => {
  const user = userEvent.setup()
  setup()
  await user.click(screen.getByRole('switch', { name: 'Auto-use' }))
  await user.click(screen.getByRole('switch', { name: 'Photo' }))
  search()
  await screen.findByRole('list', { name: 'Results' })
  expect(field(/^Name/).value).toBe('')
  click('Use')
  await waitFor(() => expect(field(/^Name/).value).toBe('Nendoroid Choso'))
  expect(calls.some(({ url }) => url.endsWith('/photo'))).toBe(false)
})

it('says that the item is already there, and still fills in a second one', async () => {
  answer = { products: [PRODUCT], existing: { id: 3, name: 'My Choso' } }
  setup()
  search()
  const link = await screen.findByRole('link', { name: 'My Choso' })
  expect(link.getAttribute('href')).toBe('/-/items/3')
  await waitFor(() => expect(field(/^Name/).value).toBe('Nendoroid Choso'))
})

it('saves without a shop photo that could not be loaded', async () => {
  photo = null
  setup()
  search()
  expect(await screen.findByText(/photo could not be loaded/)).toBeTruthy()
  click('Save item')
  await waitFor(() => expect(createItemAction).toHaveBeenCalledTimes(1))
  expect(vi.mocked(createItemAction).mock.calls[0][0]).toMatchObject({ images: [] })
})

it('starts the next item with an empty lookup', async () => {
  const user = userEvent.setup()
  setup()
  search()
  await waitFor(() => expect(field(/^Name/).value).toBe('Nendoroid Choso'))
  await user.click(screen.getByRole('button', { name: 'Save and add another' }))
  await waitFor(() => expect(field(/^Name/).value).toBe(''))
  expect(field('Barcode').value).toBe('')
  expect(screen.queryByRole('list', { name: 'Results' })).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Scan' }))
})
