// @vitest-environment happy-dom
import { cleanup, configure, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { AddWishButton, AddWishFromLink } from '@/apps/wishlist/components/add-wish-button'
import { WISH_KINDS } from '@/apps/wishlist/types'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
const location = vi.hoisted(() => ({ search: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(location.search),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/apps/books/components/book-wish-form', () => ({
  BookWishForm: ({ isbn, onDone }: { isbn?: string; onDone: () => void }) => (
    <button onClick={onDone}>Save book {isbn}</button>
  ),
}))
vi.mock('@/apps/items/components/item-wish-form', () => ({
  ItemWishForm: ({ onDone }: { onDone: () => void }) => <button onClick={onDone}>Save item</button>,
}))

beforeEach(() => {
  vi.clearAllMocks()
  location.search = ''
})
afterEach(cleanup)

const open = async () => {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Add to wishlist' }))
  await screen.findByRole('dialog', { name: 'Add to wishlist' })
  return user
}

it('opens the form of its only kind, with the ISBN', async () => {
  render(<AddWishButton kinds={['book']} isbn="9780441013593" />)
  await open()
  expect(screen.getByRole('button', { name: 'Save book 9780441013593' })).toBeTruthy()
  expect(screen.queryByRole('tab')).toBeNull()
})

it('switches between book and item without closing, and closes once it is saved', async () => {
  render(<AddWishButton kinds={WISH_KINDS} />)
  const user = await open()
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Book', 'Item'])
  expect(screen.getByRole('button', { name: /Save book/ })).toBeTruthy()
  await user.click(screen.getByRole('tab', { name: 'Item' }))
  const save = await screen.findByRole('button', { name: 'Save item' })
  await waitFor(() => expect(screen.queryByRole('button', { name: /Save book/ })).toBeNull())
  expect(screen.getByRole('dialog')).toBeTruthy()

  await user.click(save)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(toast.success).toHaveBeenCalledOnce()
  expect(router.refresh).toHaveBeenCalledOnce()
})

it('opens from a link, and takes "add" out of the address on closing', async () => {
  const { rerender } = render(<AddWishFromLink kinds={WISH_KINDS} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  location.search = '?kind=item&add='
  window.history.replaceState(null, '', '/-/wishlist?kind=item&add=')
  rerender(<AddWishFromLink kinds={WISH_KINDS} />)
  await screen.findByRole('dialog')
  await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }))
  expect(window.location.pathname + window.location.search).toBe('/-/wishlist?kind=item')
})

it('keeps a single dialog when the link is followed while it is open', async () => {
  const { rerender } = render(<AddWishFromLink kinds={WISH_KINDS} />)
  await open()
  location.search = '?add='
  rerender(<AddWishFromLink kinds={WISH_KINDS} />)
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
})
