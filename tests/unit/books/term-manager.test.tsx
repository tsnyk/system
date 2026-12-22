// @vitest-environment happy-dom
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createTermAction, deleteTermAction, renameTermAction } from '@/apps/books/actions'
import { TermManager } from '@/apps/books/components/term-manager'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

vi.mock('@/apps/books/actions', () => ({
  createTermAction: vi.fn(),
  renameTermAction: vi.fn(),
  deleteTermAction: vi.fn(),
}))

const TERMS = [
  { id: 1, name: 'Light novel', count: 0 },
  { id: 2, name: 'Manga', count: 12 },
]
const TAKEN = { ok: false, error: 'There is already a category called “Manga”.' } as const

beforeEach(() => {
  vi.resetAllMocks()
})
afterEach(cleanup)

const setup = (terms = TERMS) => {
  render(<TermManager kind="category" terms={terms} />)
  return {
    user: userEvent.setup(),
    input: screen.queryByLabelText<HTMLInputElement>('New category')!,
    rows: () => screen.queryAllByRole('listitem').map((row) => row.textContent),
  }
}

it('links to the books of a category', () => {
  const { rows } = setup()
  expect(rows()).toEqual(['Light novelNo books', 'Manga12 books'])
  expect(screen.getByRole('link').getAttribute('href')).toBe('/-/books?category=Manga')
})

it('adds with Enter, in order, and is ready for the next one', async () => {
  vi.mocked(createTermAction).mockResolvedValue({
    ok: true,
    data: { id: 3, name: 'Artbook', count: 0 },
  })
  const { user, input, rows } = setup([])
  expect(screen.getByText('No categories yet')).toBeTruthy()
  await user.type(input, 'Artbook{Enter}')
  await waitFor(() => expect(rows()).toEqual(['ArtbookNo books']))
  expect(createTermAction).toHaveBeenCalledExactlyOnceWith('category', 'Artbook')
  expect(input.value).toBe('')
  expect(document.activeElement).toBe(input)
})

it('says that a name is taken and keeps what was typed', async () => {
  vi.mocked(createTermAction).mockResolvedValue(TAKEN)
  const { user, input, rows } = setup()
  await user.type(input, 'manga{Enter}')
  expect((await screen.findByRole('alert')).textContent).toBe(TAKEN.error)
  expect(input.value).toBe('manga')
  expect(rows()).toHaveLength(2)
})

it('renames in place; Escape changes nothing', async () => {
  const { user, rows } = setup()
  const button = () => screen.getByRole('button', { name: 'Rename Light novel' })
  await user.click(button())
  await user.keyboard('X{Escape}')
  expect(renameTermAction).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(button())

  vi.mocked(renameTermAction)
    .mockResolvedValueOnce(TAKEN)
    .mockResolvedValueOnce({ ok: true, data: { id: 1, name: 'Novel', count: 0 } })
  await user.click(button())
  await user.keyboard('Manga{Enter}')
  expect((await screen.findByRole('alert')).textContent).toBe(TAKEN.error)
  const field = screen.getByLabelText<HTMLInputElement>('New name for Light novel')
  await waitFor(() => expect(field.readOnly).toBe(false))
  await user.clear(field)
  await user.keyboard('Novel{Enter}')
  await waitFor(() => expect(rows()).toEqual(['Manga12 books', 'NovelNo books']))
  expect(renameTermAction).toHaveBeenLastCalledWith('category', 1, 'Novel')
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename Novel' }))
})

it('asks before deleting and says what happens to the books', async () => {
  vi.mocked(deleteTermAction).mockResolvedValue({ ok: true, data: true })
  const { user, input, rows } = setup()
  await user.click(screen.getByRole('button', { name: 'Delete Manga' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog.textContent).toContain(
    '12 books lose this category. The books themselves are kept.',
  )
  expect(deleteTermAction).not.toHaveBeenCalled()
  await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
  await waitFor(() => expect(rows()).toEqual(['Light novelNo books']))
  expect(deleteTermAction).toHaveBeenCalledExactlyOnceWith('category', 2)
  await waitFor(() => expect(document.activeElement).toBe(input))
})
