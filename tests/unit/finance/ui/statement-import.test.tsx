// @vitest-environment happy-dom
import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { StatementImport } from '@/apps/finance/components/statement-import'
import type { ImportPreview, StatementRow } from '@/apps/finance/types'

import { account } from './fixtures'

// Simulated typing is slow on a busy machine.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

const row = (over: Partial<StatementRow> = {}): StatementRow => ({
  date: '2026-11-03',
  time: null,
  amount: '-100.10',
  balance: null,
  type: null,
  description: 'ร้านหนังสือ',
  channel: null,
  ...over,
})
const preview: ImportPreview = {
  statement: {
    bank: 'kbank',
    accountLast4: '1234',
    currency: 'THB',
    from: '2026-11-01',
    to: '2026-11-30',
    openingBalance: null,
    closingBalance: '900.00',
    rows: [
      row({ amount: '1000.00', description: 'Salary' }),
      ...Array.from({ length: 6 }, () => row()),
    ],
    warnings: [],
  },
  accountId: 1,
  duplicates: 2,
  importedBefore: null,
}

let sent: FormData[]
let answers: (object | Response)[]
beforeEach(() => {
  sent = []
  answers = []
  refresh.mockReset()
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    sent.push(init.body as FormData)
    const answer = answers.shift()!
    return Promise.resolve(answer instanceof Response ? answer : Response.json(answer))
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const setup = async (...replies: (object | Response)[]) => {
  answers = replies
  render(<StatementImport accounts={[account]} />)
  const user = userEvent.setup()
  await user.upload(
    screen.getByLabelText('Bank statement'),
    new File(['x'], 'november.pdf', { type: 'application/pdf' }),
  )
  return user
}

it('shows what is in the file and imports it into the account it belongs to', async () => {
  const user = await setup(
    { ok: true, data: preview },
    { ok: true, data: { importId: 1, accountId: 1, added: 5, skipped: 2 } },
  )
  await screen.findByText('1 Nov 2026 – 30 Nov 2026')
  const fact = (label: string) => screen.getByText(label).nextElementSibling?.textContent
  expect(fact('Money in')).toBe('+฿1,000.00')
  expect(fact('Money out')).toBe('-฿600.60')
  expect(fact('Duplicates, skipped')).toBe('2')
  expect(sent[0].has('target')).toBe(false)

  const rows = () =>
    within(screen.getByLabelText('Transactions in the file')).getAllByRole('listitem')
  expect(rows()).toHaveLength(5)
  await user.click(screen.getByRole('button', { name: 'Show all 7' }))
  expect(rows()).toHaveLength(7)

  await user.click(screen.getByRole('button', { name: 'Import 5 transactions' }))
  expect((await screen.findByRole('status')).textContent).toBe(
    '5 transactions added, 2 skipped as duplicates',
  )
  expect(JSON.parse(String(sent[1].get('target')))).toEqual({ accountId: 1 })
  expect((sent[1].get('file') as File).name).toBe('november.pdf')
  expect(refresh).toHaveBeenCalledOnce()
  expect(screen.getByText('Show transactions').getAttribute('href')).toBe('/-/finance/transactions')
})

it('asks for the password only when the file has one, and forgets it with the file', async () => {
  const locked = { ok: false, code: 'password', error: 'This file needs a password.' }
  const user = await setup(
    locked,
    { ...locked, error: 'Wrong password.' },
    {
      ok: true,
      data: preview,
    },
  )
  const field = await screen.findByLabelText<HTMLInputElement>('Password of the file')
  expect(field.type).toBe('password')
  expect(field.autocomplete).toBe('off')
  expect(document.activeElement).toBe(field)
  await user.type(field, 'wrong{Enter}')
  await screen.findByText('Wrong password.')
  expect(field.value).toBe('')
  await user.type(field, '01011990{Enter}')
  await screen.findByText('Period')
  expect(sent.map((form) => form.get('password'))).toEqual([null, 'wrong', '01011990'])
  expect(screen.queryByLabelText('Password of the file')).toBeNull()

  answers = [locked]
  await user.click(screen.getByRole('button', { name: 'Choose another file' }))
  await user.upload(screen.getByLabelText('Bank statement'), new File(['y'], 'other.pdf'))
  const again = await screen.findByLabelText<HTMLInputElement>('Password of the file')
  expect(again.value).toBe('')
  expect(sent.at(-1)!.has('password')).toBe(false)
})

it('shows warnings and creates the account for an unknown one', async () => {
  const warning = 'The balances do not add up after 2026-11-03.'
  const user = await setup(
    {
      ok: true,
      data: {
        ...preview,
        accountId: null,
        duplicates: 0,
        statement: { ...preview.statement, accountLast4: '9876', warnings: [warning] },
      },
    },
    { ok: false, error: 'This account no longer exists.' },
  )
  expect((await screen.findByRole('alert')).textContent).toBe(warning)
  const name = screen.getByLabelText<HTMLInputElement>('Name')
  expect(name.value).toBe('Kasikornbank 9876')
  await user.clear(name)
  await user.click(screen.getByRole('button', { name: 'Import 7 transactions' }))
  expect(await screen.findByText('Enter a name.')).toBeTruthy()
  expect(sent).toHaveLength(1)

  await user.type(name, 'Savings')
  await user.click(screen.getByRole('button', { name: 'Import 7 transactions' }))
  expect(await screen.findByText('This account no longer exists.')).toBeTruthy()
  expect(JSON.parse(String(sent[1].get('target')))).toEqual({
    newAccount: { name: 'Savings', bank: 'kbank', last4: '9876', currency: 'THB' },
  })
  expect(name.value).toBe('Savings')
})

it('has nothing to import when everything is saved already', async () => {
  await setup({ ok: true, data: { ...preview, duplicates: 7 } })
  await screen.findByText('Everything in this statement is already saved.')
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Import 0 transactions' }).disabled,
  ).toBe(true)
})

it('explains an ended session and an answer that is no JSON', async () => {
  const redirect = Object.defineProperty(new Response(null), 'type', { value: 'opaqueredirect' })
  const user = await setup(redirect)
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Your session has ended. Reload the page.',
  )
  answers = [new Response('<html>', { status: 502 })]
  await user.click(screen.getByRole('button', { name: 'Choose another file' }))
  await user.upload(screen.getByLabelText('Bank statement'), new File(['y'], 'other.csv'))
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      'The server did not answer properly. Try again.',
    ),
  )
})
