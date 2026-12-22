// @vitest-environment happy-dom
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  matchPurchaseAction,
  pullPurchasesAction,
  removePurchaseAction,
  saveSettingsAction,
} from '@/apps/finance/actions'
import { PaymentList } from '@/apps/finance/components/payment-picker'
import {
  AutoPullSwitch,
  MatchedCard,
  RemovedPurchases,
  SuggestionsCard,
  UnmatchedCard,
  WaitingCard,
  WithoutPrice,
} from '@/apps/finance/components/purchases-view'

import { purchase, transaction } from './fixtures'

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
vi.mock('@/apps/finance/actions', () => ({
  matchPurchaseAction: vi.fn(),
  pullPurchasesAction: vi.fn(),
  removePurchaseAction: vi.fn(),
  saveSettingsAction: vi.fn(),
}))

beforeEach(() => {
  vi.resetAllMocks()
})
afterEach(cleanup)

it('adds one waiting purchase or all of them', async () => {
  vi.mocked(pullPurchasesAction).mockResolvedValue({ ok: true, data: 1 })
  const user = userEvent.setup()
  render(<WaitingCard waiting={[purchase, { ...purchase, kind: 'item', title: 'Badge' }]} />)
  await user.click(screen.getByRole('button', { name: 'Add Badge' }))
  expect(pullPurchasesAction).toHaveBeenLastCalledWith([{ kind: 'item', refId: 7 }])
  const all = screen.getByRole<HTMLButtonElement>('button', { name: 'Add all' })
  await waitFor(() => expect(all.disabled).toBe(false))
  await user.click(all)
  expect(pullPurchasesAction).toHaveBeenLastCalledWith()
})

it('confirms a payment for everything it covers', async () => {
  vi.mocked(matchPurchaseAction).mockResolvedValue({ ok: true, data: true })
  const second = { ...purchase, id: 6, title: 'Bloom Into You 2' }
  render(
    <SuggestionsCard
      purchases={[purchase, second]}
      suggestions={[
        { purchaseId: 5, transaction },
        { purchaseId: 6, transaction },
      ]}
    />,
  )
  await userEvent.click(screen.getByRole('button', { name: /^Confirm payment/ }))
  await waitFor(() =>
    expect(vi.mocked(matchPurchaseAction).mock.calls).toEqual([
      [5, 10],
      [6, 10],
    ]),
  )
})

it('tells matched and unmatched apart, and undoes a match', async () => {
  vi.mocked(matchPurchaseAction).mockResolvedValue({ ok: true, data: true })
  render(
    <>
      <UnmatchedCard purchases={[purchase]} />
      <MatchedCard
        purchases={[{ ...purchase, id: 6, title: 'Matched', transactionId: 10 }]}
        payments={[transaction]}
      />
    </>,
  )
  const open = screen.getByRole('list', { name: 'Not matched' })
  expect(
    within(open)
      .getByRole('button', { name: /^Choose payment/ })
      .getAttribute('href'),
  ).toBe('/-/finance/purchases/5')
  const paid = screen.getByRole('list', { name: 'Paid by bank transaction' })
  expect(paid.textContent).toContain('Naiin')
  expect(paid.textContent).toContain('-฿350.00')
  await userEvent.click(within(paid).getByRole('button', { name: 'Undo match of Matched' }))
  expect(matchPurchaseAction).toHaveBeenCalledExactlyOnceWith(6, null)
})

it('asks before removing', async () => {
  vi.mocked(removePurchaseAction).mockResolvedValue({ ok: true, data: true })
  render(<UnmatchedCard purchases={[purchase]} />)
  await userEvent.click(screen.getByRole('button', { name: `Remove ${purchase.title}` }))
  expect(removePurchaseAction).not.toHaveBeenCalled()
  const dialog = await screen.findByRole('alertdialog')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
  expect(removePurchaseAction).toHaveBeenCalledExactlyOnceWith(5)
})

it('offers payments, the same amount first', async () => {
  vi.mocked(matchPurchaseAction).mockResolvedValue({ ok: true, data: true })
  render(
    <PaymentList
      purchase={purchase}
      transactions={[{ ...transaction, id: 11, amount: '-20.00', description: 'Bus' }, transaction]}
    />,
  )
  const [first] = screen.getAllByRole('listitem')
  expect(first.textContent).toContain('Same amount')
  await userEvent.click(within(first).getByRole('button', { name: 'Choose Naiin' }))
  expect(matchPurchaseAction).toHaveBeenCalledExactlyOnceWith(5, 10)
  await waitFor(() => expect(push).toHaveBeenCalledWith('/-/finance/purchases'))
})

it('adds a removed one back', async () => {
  vi.mocked(pullPurchasesAction).mockResolvedValue({ ok: true, data: 1 })
  const { rerender, container } = render(<RemovedPurchases removed={[]} />)
  expect(container.innerHTML).toBe('')
  rerender(<RemovedPurchases removed={[purchase]} />)
  const details = container.querySelector('details')!
  expect(details.open).toBe(false)
  await userEvent.click(screen.getByText('Removed (1)'))
  await userEvent.click(screen.getByRole('button', { name: `Add back ${purchase.title}` }))
  expect(pullPurchasesAction).toHaveBeenCalledExactlyOnceWith([{ kind: 'book', refId: 7 }])
})

it('puts the switch back when it could not be saved', async () => {
  vi.mocked(saveSettingsAction).mockResolvedValue({ ok: false, error: 'No.' })
  render(<AutoPullSwitch autoPull={false} />)
  const toggle = screen.getByRole('switch', { name: 'Pull automatically' })
  await userEvent.click(toggle)
  expect(saveSettingsAction).toHaveBeenCalledExactlyOnceWith({ autoPull: true })
  await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'))
  expect(refresh).not.toHaveBeenCalled()
})

it('says how many have no price', () => {
  const { rerender, container } = render(<WithoutPrice count={{ books: 3, items: 1 }} />)
  expect(container.querySelector('p')?.textContent).toBe('Without a price: 3 books and 1 item')
  expect(screen.getByRole('button', { name: 'Look up book prices' })).toBeTruthy()
  rerender(<WithoutPrice count={{ books: 0, items: 2 }} />)
  expect(container.querySelector('p')?.textContent).toBe('Without a price: 2 items')
  expect(screen.queryByRole('button')).toBeNull()
})
