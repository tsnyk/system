// @vitest-environment happy-dom
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { deleteBookWishAction } from '@/apps/books/actions'
import { deleteItemAction, gotItemAction } from '@/apps/items/actions'
import { WishList } from '@/apps/wishlist/components/wish-list'
import type { Wish } from '@/apps/wishlist/types'

import { bookWish, itemWish } from './wishes'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }))
const location = vi.hoisted(() => ({ pathname: '/-/wishlist' }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => location.pathname,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/apps/books/actions', () => ({ deleteBookWishAction: vi.fn() }))
vi.mock('@/apps/items/actions', () => ({ deleteItemAction: vi.fn(), gotItemAction: vi.fn() }))
vi.mock('@/apps/books/components/book-wish-form', () => ({
  BookWishForm: ({ wish, onDone }: { wish: { title: string }; onDone: () => void }) => (
    <button onClick={onDone}>Save book {wish.title}</button>
  ),
}))
vi.mock('@/apps/items/components/item-wish-form', () => ({
  ItemWishForm: ({ item, onDone }: { item: { name: string }; onDone: () => void }) => (
    <button onClick={onDone}>Save item {item.name}</button>
  ),
}))

const BOOK = bookWish({
  id: 7,
  title: 'Dune',
  price: '250.00',
  url: 'https://www.shop.test/dune?a=1',
})
const KEYCHAIN = itemWish({ id: 7, title: 'Totoro', price: '350.00', quantity: 2 })
const PLUSH = itemWish({ id: 8, title: 'Plush', url: 'javascript:alert(1)' })

beforeEach(() => {
  vi.resetAllMocks()
  location.pathname = '/-/wishlist'
})
afterEach(cleanup)

const setup = (wishes: Wish[] = [BOOK, KEYCHAIN, PLUSH]) => ({
  user: userEvent.setup(),
  ...render(<WishList wishes={wishes} />),
})
const card = (title: string) => screen.getByRole('heading', { name: title }).closest('li')!
const titles = () => screen.queryAllByRole('heading', { level: 2 }).map((el) => el.textContent)
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })

it('shows both kinds, told apart by a label, with price, quantity and shop', () => {
  setup()
  expect(titles()).toEqual(['Dune', 'Totoro', 'Plush'])
  expect(within(card('Dune')).getByText('Book')).toBeTruthy()
  expect(within(card('Totoro')).getByText('Item')).toBeTruthy()
  expect(card('Totoro').textContent).toMatch(/THB\s350\.00 · 2 pieces/)
  const shop = within(card('Dune')).getByRole<HTMLAnchorElement>('link', { name: /shop\.test/ })
  expect(shop.getAttribute('href')).toBe('https://www.shop.test/dune?a=1')
  expect(shop.target).toBe('_blank')
  expect(shop.rel).toContain('noopener')
  // Not an address to link to.
  expect(within(card('Plush')).queryByRole('link')).toBeNull()
  expect(button('Got it: Dune').getAttribute('href')).toBe('/-/books/new?wish=7')
})

it("does not label the kind on the app's own page", () => {
  location.pathname = '/-/items/wishlist'
  setup([KEYCHAIN])
  expect(within(card('Totoro')).queryByText('Item')).toBeNull()
})

it('says when there is nothing, or what the page wants to say then', () => {
  const { rerender } = setup([])
  expect(screen.getByText('Your wishlist is empty')).toBeTruthy()
  rerender(<WishList wishes={[]} empty="No matches" />)
  expect(screen.queryByText('Your wishlist is empty')).toBeNull()
  expect(screen.getByText('No matches')).toBeTruthy()
})

it('takes an item off the list once it is there, and moves the focus on', async () => {
  let finish!: (result: { ok: true; data: never }) => void
  vi.mocked(gotItemAction).mockReturnValue(new Promise((resolve) => (finish = resolve)))
  const { user } = setup()
  await user.click(button('Got it: Totoro'))
  await user.click(button('Got it: Totoro')) // busy: does nothing
  expect(gotItemAction).toHaveBeenCalledExactlyOnceWith(
    7,
    expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
  )
  expect(card('Totoro').getAttribute('aria-busy')).toBe('true')
  expect(card('Plush').getAttribute('aria-busy')).toBeNull()

  finish({ ok: true, data: {} as never })
  // The book with the same id stays.
  await waitFor(() => expect(titles()).toEqual(['Dune', 'Plush']))
  await waitFor(() => expect(document.activeElement).toBe(card('Plush')))
  expect(router.refresh).toHaveBeenCalledOnce()
  const [, options] = vi.mocked(toast.success).mock.lastCall!
  ;(options!.action as unknown as { onClick: () => void }).onClick()
  expect(router.push).toHaveBeenCalledWith('/-/items/7')
})

it('shows an item again that is wished for once more', async () => {
  vi.mocked(gotItemAction).mockResolvedValue({ ok: true, data: {} as never })
  const { user, rerender } = setup([KEYCHAIN])
  await user.click(button('Got it: Totoro'))
  await waitFor(() => expect(titles()).toEqual([]))
  rerender(
    <WishList
      wishes={[itemWish({ id: 7, title: 'Totoro' }, { updatedAt: '2026-02-01T00:00:00.000Z' })]}
    />,
  )
  expect(titles()).toEqual(['Totoro'])
})

it('keeps the card when "Got it" fails', async () => {
  vi.mocked(gotItemAction).mockResolvedValueOnce({ ok: false, error: 'Something went wrong.' })
  const { user } = setup()
  await user.click(button('Got it: Totoro'))
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong.'))
  expect(titles()).toEqual(['Dune', 'Totoro', 'Plush'])

  vi.mocked(gotItemAction).mockRejectedValueOnce(new Error('offline'))
  await user.click(button('Got it: Totoro'))
  await waitFor(() =>
    expect(toast.error).toHaveBeenLastCalledWith('Could not reach the server. Try again.'),
  )
  expect(card('Totoro').getAttribute('aria-busy')).toBeNull()
  expect(document.activeElement).toBe(button('Got it: Totoro'))
  expect(toast.success).not.toHaveBeenCalled()
})

it('asks before it removes a wish, and stays open when that fails', async () => {
  vi.mocked(deleteBookWishAction)
    .mockResolvedValueOnce({ ok: false, error: 'Something went wrong.' })
    .mockResolvedValueOnce({ ok: true, data: true })
  const { user } = setup()
  // Changed my mind: back to where it was.
  await user.click(button('Remove Dune'))
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(document.activeElement).toBe(button('Remove Dune')))

  await user.click(button('Remove Dune'))
  const dialog = await screen.findByRole('alertdialog')
  expect(deleteBookWishAction).not.toHaveBeenCalled()

  await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Something went wrong.'))
  expect(screen.getByRole('alertdialog')).toBeTruthy()

  await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  expect(deleteBookWishAction).toHaveBeenLastCalledWith(7)
  expect(deleteItemAction).not.toHaveBeenCalled()
  expect(titles()).toEqual(['Totoro', 'Plush'])
  await waitFor(() => expect(document.activeElement).toBe(card('Totoro')))
})

it('removes an item with its own action', async () => {
  vi.mocked(deleteItemAction).mockResolvedValue({ ok: true, data: true })
  const { user } = setup()
  await user.click(button('Remove Plush'))
  const dialog = await screen.findByRole('alertdialog')
  await user.click(within(dialog).getByRole('button', { name: 'Remove' }))
  await waitFor(() => expect(titles()).toEqual(['Dune', 'Totoro']))
  expect(deleteItemAction).toHaveBeenCalledExactlyOnceWith(8)
  expect(deleteBookWishAction).not.toHaveBeenCalled()
})

it('edits with the form of its kind', async () => {
  const { user } = setup()
  await user.click(button('Edit Totoro'))
  await user.click(await screen.findByRole('button', { name: 'Save item Totoro' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(router.refresh).toHaveBeenCalledOnce()
  await user.click(button('Edit Dune'))
  expect(await screen.findByRole('button', { name: 'Save book Dune' })).toBeTruthy()
})
