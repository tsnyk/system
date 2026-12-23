// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { checkIsbnAction } from '@/apps/books/actions'
import { IsbnCheck } from '@/apps/books/components/isbn-check'
import type { Book, BookWish } from '@/apps/books/types'
import { scanCamera } from '@/components/scanner/scan'

vi.setConfig({ testTimeout: 30_000 })
vi.mock('@/apps/books/actions', () => ({ checkIsbnAction: vi.fn() }))
vi.mock('@/components/scanner/scan', async (original) => ({
  ...(await original<typeof import('@/components/scanner/scan')>()),
  scanCamera: vi.fn(() => () => undefined),
}))

const OWNED = '9786165756693'
const OTHER = '9786161843441'
const book = { id: 3, title: 'Mine', series: 'S', volumeNumber: '2', coverImageUrl: null } as Book

beforeEach(() => {
  vi.mocked(checkIsbnAction)
    .mockReset()
    .mockImplementation(async (isbn13) => ({
      ok: true,
      data: { isbn13, book: isbn13 === OWNED ? book : null, wish: null },
    }))
})
afterEach(cleanup)

it('says yes with a link, then no with a way to add it', async () => {
  render(<IsbnCheck />)
  const user = userEvent.setup()
  await user.keyboard(`978-616-5756-69-3{Enter}`)
  expect(await screen.findByText('In your library')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe('/-/books/3')

  // The number is selected, so the next scan replaces it.
  await user.keyboard(`${OTHER}{Enter}`)
  expect(await screen.findByText('Not in your library')).toBeTruthy()
  const add = screen.getByText('Add book').closest('a')
  expect(add?.getAttribute('href')).toBe(`/-/books/new?isbn=${OTHER}`)
  expect(vi.mocked(checkIsbnAction).mock.lastCall).toEqual([OTHER])
})

it('checks what the camera reads', async () => {
  render(<IsbnCheck />)
  await userEvent.setup().click(screen.getByRole('button', { name: 'Scan' }))
  await screen.findByRole('dialog')
  act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(OWNED))
  expect(await screen.findByText('In your library')).toBeTruthy()
  expect(checkIsbnAction).toHaveBeenCalledTimes(1)
})

it('explains a wrong number without asking', async () => {
  render(<IsbnCheck />)
  await userEvent.setup().keyboard('9786165756694{Enter}')
  expect(screen.getByText(/check digit is wrong/)).toBeTruthy()
  expect(checkIsbnAction).not.toHaveBeenCalled()
})

it('offers the wishlist, and says when the book is on it', async () => {
  render(<IsbnCheck />)
  const user = userEvent.setup()
  await user.keyboard(`${OTHER}{Enter}`)
  expect(await screen.findByRole('button', { name: 'Add to wishlist' })).toBeTruthy()

  const wish = { id: 9, title: 'Wanted', price: null, currency: 'THB' } as BookWish
  vi.mocked(checkIsbnAction).mockResolvedValue({
    ok: true,
    data: { isbn13: '9780306406157', book: null, wish },
  })
  await user.keyboard('9780306406157{Enter}')
  expect(await screen.findByText('On your wishlist')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Add to wishlist' })).toBeNull()
  const add = screen.getByText('Add book').closest('a')
  expect(add?.getAttribute('href')).toBe('/-/books/new?wish=9')
})
