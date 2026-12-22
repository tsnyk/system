// @vitest-environment happy-dom
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  addTransactionAction,
  deleteTransactionAction,
  updateTransactionAction,
} from '@/apps/finance/actions'
import { AddTransactionButton } from '@/apps/finance/components/transaction-actions'
import { TransactionRow } from '@/apps/finance/components/transaction-row'

import { account, transaction } from './fixtures'

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

vi.mock('@/apps/finance/actions', () => ({
  addTransactionAction: vi.fn(),
  applyKeywordsAction: vi.fn(),
  deleteTransactionAction: vi.fn(),
  updateTransactionAction: vi.fn(),
}))

const CATEGORIES = [
  { id: 1, name: 'Books', kind: 'expense' as const },
  { id: 2, name: 'Salary', kind: 'income' as const },
]
const row = (over = {}) =>
  render(
    <ul>
      <TransactionRow transaction={{ ...transaction, ...over }} categories={CATEGORIES} />
    </ul>,
  )

beforeEach(() => {
  vi.resetAllMocks()
})
afterEach(cleanup)

it('changes the category in the row, and changes it back if that fails', async () => {
  vi.mocked(updateTransactionAction)
    .mockResolvedValueOnce({ ok: true, data: transaction })
    .mockResolvedValueOnce({ ok: false, error: 'No.' })
  const user = userEvent.setup()
  row()
  const select = screen.getByRole('combobox', { name: 'Category of Naiin' })
  expect(select.textContent).toBe('No category')
  await user.click(select)
  await user.click(await screen.findByRole('option', { name: 'Books' }))
  expect(updateTransactionAction).toHaveBeenLastCalledWith(10, { categoryId: 1 })
  await waitFor(() => expect(select.textContent).toBe('Books'))

  await user.click(select)
  await user.click(await screen.findByRole('option', { name: 'No category' }))
  expect(updateTransactionAction).toHaveBeenLastCalledWith(10, { categoryId: null })
  await waitFor(() => expect(select.textContent).toBe('Books'))
})

it('shows what a payment covers and saves a note', async () => {
  vi.mocked(updateTransactionAction).mockResolvedValue({ ok: true, data: transaction })
  row({ purchases: [{ id: 5, title: 'Bloom Into You 1' }] })
  expect(screen.getByRole('link', { name: 'Bloom Into You 1' }).getAttribute('href')).toBe(
    '/-/finance/purchases/5',
  )
  // From a statement: only the import can take it away.
  expect(screen.queryByRole('button', { name: 'Delete Naiin' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Add note for Naiin' }))
  await userEvent.type(screen.getByLabelText('Note for Naiin'), 'gift')
  await userEvent.click(screen.getByRole('button', { name: 'Save note' }))
  expect(updateTransactionAction).toHaveBeenCalledExactlyOnceWith(10, { note: 'gift' })
  const button = await screen.findByRole('button', { name: 'Edit note for Naiin' })
  expect(document.activeElement).toBe(button)
  expect(screen.getByText('gift')).toBeTruthy()
})

it('deletes one entered by hand after asking', async () => {
  vi.mocked(deleteTransactionAction).mockResolvedValue({ ok: true, data: true })
  row({ source: 'manual' })
  await userEvent.click(screen.getByRole('button', { name: 'Delete Naiin' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(dialog.textContent).toContain('-฿350.00 on 3 Nov 2026 will be deleted.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  expect(deleteTransactionAction).toHaveBeenCalledExactlyOnceWith(10)
})

it('adds cash that was spent', async () => {
  vi.mocked(addTransactionAction).mockResolvedValue({ ok: true, data: transaction })
  render(<AddTransactionButton today="2026-11-03" accounts={[account]} categories={CATEGORIES} />)
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await user.type(await screen.findByLabelText('Amount'), '1,250')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect((await screen.findByRole('alert')).textContent).toBe('Enter a description.')
  await user.type(screen.getByLabelText('Description'), 'ข้าวมันไก่')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(addTransactionAction).toHaveBeenCalledExactlyOnceWith({
    accountId: null,
    date: '2026-11-03',
    amount: '-1250.00',
    currency: 'THB',
    description: 'ข้าวมันไก่',
    categoryId: null,
    note: null,
  })
})
