// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { checkIsbnAction, searchLibraryAction } from '@/apps/books/actions'
import { Bookcheck } from '@/apps/books/components/bookcheck'
import type { Book } from '@/apps/books/types'
import { scanCamera } from '@/components/scanner/scan'

vi.setConfig({ testTimeout: 30_000 })
vi.mock('@/apps/books/actions', () => ({ checkIsbnAction: vi.fn(), searchLibraryAction: vi.fn() }))
vi.mock('@/components/scanner/scan', async (original) => ({
  ...(await original<typeof import('@/components/scanner/scan')>()),
  scanCamera: vi.fn(() => () => undefined),
}))

const OWNED = '9786165756693'
const OTHER = '9786161843441'
const book = { id: 3, title: 'Mine', series: 'S', volumeNumber: '2', coverImageUrl: null }

const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'ISBN or title' })

beforeEach(() => {
  vi.mocked(checkIsbnAction)
    .mockReset()
    .mockImplementation(async (isbn13) => ({
      ok: true,
      data: { isbn13, book: isbn13 === OWNED ? (book as Book) : null, wish: null },
    }))
  vi.mocked(searchLibraryAction)
    .mockReset()
    .mockResolvedValue({ ok: true, data: { books: [book], total: 1 } })
})
afterEach(cleanup)

it('shows a book that is there, then checks the next one', async () => {
  render(<Bookcheck />)
  const user = userEvent.setup()
  await user.type(field(), `${OWNED}{Enter}`)
  expect(await screen.findByText('In your library')).toBeTruthy()
  expect(screen.getByText('S · Vol. 2')).toBeTruthy()
  const open = screen.getByText('Open book').closest('a')
  expect(open?.getAttribute('href')).toBe('/-/books/3')
  expect(open?.target).toBe('_blank')

  await user.click(screen.getByRole('button', { name: 'Scan' }))
  await screen.findByRole('dialog')
  act(() => vi.mocked(scanCamera).mock.lastCall![1].onFound(OTHER))
  expect(await screen.findByText('Not in your library')).toBeTruthy()
  expect(screen.getByText(OTHER)).toBeTruthy()
  const add = screen.getByText('Add book').closest('a')
  expect(add?.getAttribute('href')).toBe(`/-/books/new?isbn=${OTHER}`)
})

it('explains a wrong number without asking', async () => {
  render(<Bookcheck />)
  await userEvent.setup().type(field(), '9786165756694{Enter}')
  expect(screen.getByText(/check digit is wrong/)).toBeTruthy()
  expect(checkIsbnAction).not.toHaveBeenCalled()
  expect(searchLibraryAction).not.toHaveBeenCalled()
})

it('keeps the number when the server is out of reach', async () => {
  vi.mocked(checkIsbnAction).mockRejectedValueOnce(new Error('Failed to fetch'))
  render(<Bookcheck />)
  const user = userEvent.setup()
  await user.type(field(), OWNED)
  expect(await screen.findByText(/Could not reach the server/)).toBeTruthy()
  expect(field().value).toBe(OWNED)
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('In your library')).toBeTruthy()
})

it('offers to sign in when the session has ended', async () => {
  vi.mocked(checkIsbnAction).mockResolvedValue({ ok: false, error: 'Ended.', signedOut: true })
  render(<Bookcheck />)
  await userEvent.setup().type(field(), OWNED)
  const link = await screen.findByText('Sign in')
  expect(link.closest('a')?.getAttribute('href')).toBe('/bookcheck/sign-in')
})

it('lists the books that match words', async () => {
  render(<Bookcheck />)
  const user = userEvent.setup()
  await user.type(field(), 'mine{Enter}')
  expect(await screen.findByText('1 match in your library')).toBeTruthy()
  expect(searchLibraryAction).toHaveBeenCalledExactlyOnceWith('mine')
  expect(screen.getByText('Mine').closest('a')?.getAttribute('href')).toBe('/-/books/3')
  expect(checkIsbnAction).not.toHaveBeenCalled()

  vi.mocked(searchLibraryAction).mockResolvedValue({ ok: true, data: { books: [], total: 0 } })
  await user.clear(field())
  await user.type(field(), 'other{Enter}')
  expect(await screen.findByText('No match in your library')).toBeTruthy()
})
