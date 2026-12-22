// @vitest-environment happy-dom
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createItemAction, updateItemAction } from '@/apps/items/actions'
import { ItemEditor } from '@/apps/items/components/item-editor'
import type { Item, ItemFacets } from '@/apps/items/types'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 120_000 })
configure({ asyncUtilTimeout: 20_000 })

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/apps/items/actions', () => ({ createItemAction: vi.fn(), updateItemAction: vi.fn() }))

const FACETS: ItemFacets = {
  series: ['Blue Archive'],
  characters: ['Hoshino'],
  brands: [],
  stores: [],
  locations: [],
  tags: [],
}
const image = (name: string) => ({ file: `${name}.webp`, width: 1, height: 1 })
const uploaded = (name: string) => Response.json({ ok: true, data: image(name) })
const photo = (name: string) => new File(['x'], `${name}.jpg`, { type: 'image/jpeg' })

/** Uploads wait here until a test answers them. */
let uploads: { name: string; answer: (response: Response) => void; signal: AbortSignal }[]

beforeEach(() => {
  uploads = []
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    const file = (init.body as FormData).get('file') as File
    return new Promise<Response>((answer, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('aborted')))
      uploads.push({ name: file.name, answer, signal: init.signal! })
    })
  })
  vi.mocked(createItemAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: 7 } as Item })
  vi.mocked(updateItemAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: 7 } as Item })
  push.mockReset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup(item?: Item) {
  const view = render(<ItemEditor item={item} facets={FACETS} />)
  return {
    ...view,
    user: userEvent.setup(),
    name: screen.getByLabelText<HTMLInputElement>(/^Name/),
    addPhotos: (...names: string[]) =>
      fireEvent.change(screen.getByLabelText('Choose photos'), {
        target: { files: names.map(photo) },
      }),
    save: () => fireEvent.click(screen.getByRole('button', { name: /^Save (item|changes)$/ })),
    answer: (name: string, response: Response) =>
      act(async () => {
        uploads.find((upload) => upload.name === `${name}.jpg`)!.answer(response)
      }),
  }
}
const fill = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })
const sentImages = () =>
  (vi.mocked(createItemAction).mock.calls[0][0] as { images: string[] }).images

it('uploads at once, and saving waits for it', async () => {
  const { name, addPhotos, save, answer } = setup()
  addPhotos('a', 'b')
  await waitFor(() => expect(uploads).toHaveLength(2))
  fill(name, 'Keychain')
  save()
  expect(await screen.findByText(/as soon as the photos are uploaded/)).toBeTruthy()
  // Answered in the other order; the item keeps the order of the form.
  await answer('b', uploaded('B'))
  expect(createItemAction).not.toHaveBeenCalled()
  await answer('a', uploaded('A'))
  await waitFor(() => expect(push).toHaveBeenCalledWith('/-/items/7'))
  expect(sentImages()).toEqual(['A.webp', 'B.webp'])
})

it('shows why a photo failed, does not save without it, and tries again', async () => {
  const { user, name, addPhotos, save, answer } = setup()
  addPhotos('a')
  await waitFor(() => expect(uploads).toHaveLength(1))
  fill(name, 'Keychain')
  save()
  await answer('a', Response.json({ ok: false, error: 'Too large.' }, { status: 400 }))
  expect(await screen.findByText('Too large.')).toBeTruthy()
  expect(await screen.findByText(/Some photos were not uploaded/)).toBeTruthy()
  expect(createItemAction).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Try again' }))
  await waitFor(() => expect(uploads).toHaveLength(2))
  await act(async () => uploads[1].answer(uploaded('A')))
  save()
  await waitFor(() => expect(createItemAction).toHaveBeenCalledTimes(1))
  expect(sentImages()).toEqual(['A.webp'])
})

it('reorders and removes photos', async () => {
  const saved = { ...savedItem, images: ['1', '2', '3'].map(image) }
  const { user, save } = setup(saved)
  const forward = screen.getByRole('button', { name: 'Move photo 3 forward' })
  await user.click(forward)
  expect(document.activeElement).toBe(forward)
  await user.click(forward)
  await user.click(screen.getByRole('button', { name: 'Remove photo 2' }))
  save()
  await waitFor(() => expect(updateItemAction).toHaveBeenCalledTimes(1))
  expect(vi.mocked(updateItemAction).mock.calls[0]).toMatchObject([
    3,
    { images: ['3.webp', '2.webp'] },
  ])
})

it('saves and starts the next item of the haul', async () => {
  const { user, name } = setup()
  fill(name, 'First')
  await user.type(screen.getByLabelText(/^Store/), 'ani')
  await user.click(await screen.findByRole('option', { name: 'animate Bangkok' }))
  await user.type(screen.getByLabelText(/^Characters/), 'Mika{Enter}Ho')
  fill(screen.getByLabelText(/^Price/), '350')
  // Open suggestions hide the rest of the page from screen readers, but not from clicks.
  await user.click(screen.getByRole('button', { name: 'Save and add another', hidden: true }))
  await waitFor(() => expect(name.value).toBe(''))
  expect(vi.mocked(createItemAction).mock.calls[0][0]).toMatchObject({
    name: 'First',
    store: 'animate Bangkok',
    characters: ['Mika', 'Ho'],
    price: '350',
  })
  expect(screen.getByLabelText<HTMLInputElement>(/^Store/).value).toBe('animate Bangkok')
  expect(screen.getByLabelText<HTMLInputElement>(/^Price/).value).toBe('')
  expect(screen.queryByText('Mika')).toBeNull()
  expect(push).not.toHaveBeenCalled()
})

it('asks before leaving with unsaved entries, and leaving stops uploads', async () => {
  const { user, addPhotos, unmount } = setup()
  addPhotos('a')
  await waitFor(() => expect(uploads).toHaveLength(1))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(await screen.findByText(/Photos are still uploading/)).toBeTruthy()
  expect(push).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Leave' }))
  expect(push).toHaveBeenCalledWith('/-/items')
  unmount()
  expect(uploads[0].signal.aborted).toBe(true)
})

it('keeps the entries when saving fails', async () => {
  vi.mocked(createItemAction).mockRejectedValue(new Error('offline'))
  const { name, save } = setup()
  save()
  expect(await screen.findByText('Give the item a name.')).toBeTruthy()
  expect(document.activeElement).toBe(name)
  fill(name, 'Keychain')
  save()
  expect(await screen.findByText(/Could not reach the server/)).toBeTruthy()
  expect(name.value).toBe('Keychain')
  expect(push).not.toHaveBeenCalled()
})

const savedItem: Item = {
  id: 3,
  name: 'Saved',
  category: 'badge',
  status: 'owned',
  series: null,
  characters: [],
  brand: null,
  store: null,
  storeUrl: null,
  orderNumber: null,
  quantity: 1,
  price: null,
  currency: 'THB',
  purchasedOn: null,
  releaseOn: null,
  condition: null,
  location: null,
  barcode: null,
  tags: [],
  notes: null,
  images: [],
  createdAt: '',
  updatedAt: '',
}
