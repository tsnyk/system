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
const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push }) }))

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
const october: ImportPreview = {
  ...preview,
  duplicates: 0,
  statement: { ...preview.statement, from: '2026-10-01', to: '2026-10-31' },
}
const unknown = (over: Partial<ImportPreview['statement']> = {}): ImportPreview => ({
  ...preview,
  accountId: null,
  duplicates: 0,
  statement: { ...preview.statement, accountLast4: '9876', ...over },
})

/** What the server answers about one file. */
interface Fake {
  preview?: ImportPreview
  password?: string
  /** instead of saving */
  refuse?: string
  answer?: Response
  /** saving waits for this */
  wait?: Promise<void>
}
let server: Record<string, Fake>
let sent: FormData[]
const targets = () =>
  sent.filter((form) => form.has('target')).map((form) => JSON.parse(String(form.get('target'))))

beforeEach(() => {
  sent = []
  refresh.mockReset()
  push.mockReset()
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const form = init.body as FormData
    sent.push(form)
    const file = server[(form.get('file') as File).name]
    if (file.answer) return file.answer
    if (file.password && form.get('password') !== file.password)
      return Response.json({ ok: false, code: 'password', error: 'Password?' })
    const data = file.preview ?? preview
    if (!form.has('target')) return Response.json({ ok: true, data })
    await file.wait
    if (file.refuse) return Response.json({ ok: false, error: file.refuse })
    const added = data.statement.rows.length - data.duplicates
    return Response.json({
      ok: true,
      data: { importId: 1, accountId: 1, added, skipped: data.duplicates },
    })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const files = (...names: string[]) => names.map((name) => new File([name], name))
const chooser = () => screen.getByLabelText<HTMLInputElement>('Bank statements')
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const said = () => screen.getByRole('status').textContent
const setup = async (answers: Record<string, Fake>) => {
  server = answers
  render(<StatementImport accounts={[account]} />)
  const user = userEvent.setup()
  await user.upload(chooser(), files(...Object.keys(answers)))
  return user
}

it('shows what is in a single file and imports it into the account it belongs to', async () => {
  const user = await setup({ 'november.pdf': {} })
  await screen.findByText('1 Nov 2026 – 30 Nov 2026')
  const fact = (label: string) => screen.getByText(label).nextElementSibling?.textContent
  expect(fact('Money in')).toBe('+฿1,000.00')
  expect(fact('Money out')).toBe('-฿600.60')
  expect(fact('Duplicates, skipped')).toBe('2')
  expect(sent[0].has('target')).toBe(false)
  expect(screen.queryByRole('checkbox')).toBeNull()

  const rows = () =>
    within(screen.getByLabelText('Transactions in the file')).getAllByRole('listitem')
  expect(rows()).toHaveLength(5)
  await user.click(button('Show all 7'))
  expect(rows()).toHaveLength(7)

  await user.click(button('Import 5 transactions'))
  await waitFor(() => expect(said()).toBe('5 transactions added, 2 skipped as duplicates'))
  expect(targets()).toEqual([{ accountId: 1 }])
  expect(refresh).toHaveBeenCalledOnce()
  expect(screen.getByText('Show transactions').getAttribute('href')).toBe('/-/finance/transactions')

  await user.click(button('Import more'))
  expect(document.activeElement).toBe(chooser())
})

it('asks for the password only when the file has one, and forgets it with the file', async () => {
  const user = await setup({ 'november.pdf': { password: '01011990' } })
  const field = await screen.findByLabelText<HTMLInputElement>('Password of the file')
  expect(field.type).toBe('password')
  expect(field.autocomplete).toBe('off')
  expect(document.activeElement).toBe(field)
  expect(screen.queryByRole('checkbox')).toBeNull()
  await user.type(field, 'wrong{Enter}')
  await screen.findByText('This password does not open the file.')
  expect(field.value).toBe('')
  expect(document.activeElement).toBe(field)
  await user.type(field, '01011990{Enter}')
  await screen.findByText('Period')
  expect(sent.map((form) => form.get('password'))).toEqual([null, 'wrong', '01011990'])
  expect(screen.queryByLabelText('Password of the file')).toBeNull()

  server = { 'other.pdf': { password: 'x' } }
  await user.click(button('Remove november.pdf'))
  await user.upload(chooser(), files('other.pdf'))
  const again = await screen.findByLabelText<HTMLInputElement>('Password of the file')
  expect(again.value).toBe('')
  expect(sent.at(-1)!.has('password')).toBe(false)
})

it('shows warnings and creates the account for an unknown one', async () => {
  const warning = 'The balances do not add up after 2026-11-03.'
  const user = await setup({
    'november.pdf': {
      preview: unknown({ warnings: [warning] }),
      refuse: 'This account no longer exists.',
    },
  })
  expect((await screen.findByRole('note')).textContent).toBe(warning)
  const name = () => screen.getByLabelText<HTMLInputElement>('Name')
  expect(name().value).toBe('Kasikornbank 9876')
  await user.clear(name())
  await user.click(button('Import 7 transactions'))
  expect(await screen.findByText('Enter a name.')).toBeTruthy()
  expect(document.activeElement).toBe(name())
  expect(sent).toHaveLength(1)

  await user.type(name(), 'Savings')
  await user.click(button('Import 7 transactions'))
  expect(await screen.findByText('This account no longer exists.')).toBeTruthy()
  expect(targets()).toEqual([
    { newAccount: { name: 'Savings', bank: 'kbank', last4: '9876', currency: 'THB' } },
  ])
  expect(name().value).toBe('Savings')
  await user.click(button('Try again'))
  await waitFor(() => expect(button('Import 7 transactions').disabled).toBe(false))
  expect(name().value).toBe('Savings')
})

it('has nothing to import when everything is saved already', async () => {
  await setup({ 'november.pdf': { preview: { ...preview, duplicates: 7 } } })
  await screen.findByText('Everything is saved already')
  expect(button('Import 0 transactions').disabled).toBe(true)
})

it('explains an ended session and an answer that is no JSON', async () => {
  const redirect = Object.defineProperty(new Response(null), 'type', { value: 'opaqueredirect' })
  const user = await setup({ 'november.pdf': { answer: redirect } })
  expect(await screen.findAllByText('Your session has ended. Reload the page.')).not.toHaveLength(0)
  server = { 'other.csv': { answer: new Response('<html>', { status: 502 }) } }
  await user.click(button('Remove november.pdf'))
  await user.upload(chooser(), files('other.csv'))
  await screen.findByText('The server did not answer properly. Try again.')
})

it('lists several files, and imports the ticked ones', async () => {
  const importedBefore = { importId: 3, accountName: 'Salary', createdAt: '2026-12-03T05:00:00Z' }
  const user = await setup({
    'october.pdf': { preview: october },
    'november.pdf': {},
    'saved.pdf': { preview: { ...preview, duplicates: 7, importedBefore } },
    'broken.pdf': { answer: Response.json({ ok: false, error: 'This is not a statement.' }) },
  })
  await screen.findByText('This is not a statement.')
  expect(screen.getByText('5 new, 2 already saved')).toBeTruthy()
  expect(screen.getByText('Imported on 3 Dec 2026')).toBeTruthy()
  const tick = (name: string) => screen.getByRole('checkbox', { name: `Import ${name}` })
  expect(tick('october.pdf').getAttribute('aria-checked')).toBe('true')
  expect(tick('saved.pdf').getAttribute('aria-checked')).toBe('false')
  expect(tick('saved.pdf').getAttribute('aria-disabled')).toBe('true')
  expect(screen.getByText('12 new transactions')).toBeTruthy()

  await user.click(button('Select none'))
  expect(button('Import 0 statements').disabled).toBe(true)
  await user.click(button('Select all'))

  const details = button(/^october\.pdf/)
  expect(details.getAttribute('aria-expanded')).toBe('false')
  await user.click(details)
  expect(screen.getByText('1 Oct 2026 – 31 Oct 2026')).toBeTruthy()

  await user.click(button('Import 2 statements'))
  await waitFor(() => expect(said()).toBe('12 transactions added, 2 skipped as duplicates'))
  expect(screen.getByText('7 transactions added')).toBeTruthy()
  expect(targets()).toHaveLength(2)
  expect(refresh).toHaveBeenCalledOnce()
})

it('says that overlapping statements may add less', async () => {
  await setup({ 'a.pdf': {}, 'b.pdf': {} })
  expect(await screen.findByText('Up to 10 new transactions')).toBeTruthy()
})

it('opens all files with one password, and says which it did not open', async () => {
  const user = await setup({
    'a.pdf': { password: 'one', preview: october },
    'b.pdf': { password: 'one' },
    'c.pdf': { password: 'two' },
  })
  await waitFor(() => expect(said()).toBe('3 files need a password'))
  expect(
    screen
      .getByRole('checkbox', { name: 'These files have the same password' })
      .getAttribute('aria-checked'),
  ).toBe('true')
  const field = screen.getByLabelText('Password of the files')
  expect(document.activeElement).toBe(field)
  await user.type(field, 'wrong{Enter}')
  await screen.findByText('This password did not open a.pdf, b.pdf, c.pdf.')
  await user.type(screen.getByLabelText('Password of the files'), 'one{Enter}')

  const last = await screen.findByLabelText('Password of c.pdf')
  await waitFor(() => expect(said()).toBe('1 file needs a password. 2 statements ready to import'))
  expect(document.activeElement).toBe(last)
  await user.type(last, 'two{Enter}')
  await waitFor(() => expect(said()).toBe('3 statements ready to import'))
  expect(document.activeElement).toBe(screen.getByRole('group', { name: 'Chosen files' }))
})

it('takes a password for each file', async () => {
  const user = await setup({ 'a.pdf': { password: 'one' }, 'b.pdf': { password: 'two' } })
  await waitFor(() => expect(said()).toBe('2 files need a password'))
  await user.click(screen.getByRole('checkbox', { name: 'These files have the same password' }))
  await user.type(screen.getByLabelText('Password of a.pdf'), 'one{Enter}')
  await waitFor(() => expect(said()).toBe('1 file needs a password. 1 statement ready to import'))
  await user.type(screen.getByLabelText('Password of b.pdf'), 'two{Enter}')
  await waitFor(() => expect(said()).toBe('2 statements ready to import'))
  // "one" was never tried on b.pdf.
  const tried = sent.filter((form) => (form.get('file') as File).name === 'b.pdf')
  expect(tried.map((form) => form.get('password'))).toEqual([null, 'two'])
})

it('describes a new account once for all its statements', async () => {
  const user = await setup({
    'a.pdf': { preview: unknown() },
    'b.pdf': { preview: unknown({ from: '2026-10-01', to: '2026-10-31' }) },
  })
  await waitFor(() => expect(said()).toBe('2 statements ready to import'))
  await user.click(button(/^a\.pdf/))
  await user.type(screen.getByLabelText('Name'), '!')
  await user.click(button(/^a\.pdf/))
  await user.click(button(/^b\.pdf/))
  expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Kasikornbank 9876!')
})

it('goes on after a file that fails, and warns before the page is left', async () => {
  let go = () => {}
  const wait = new Promise<void>((resolve) => (go = resolve))
  const user = await setup({
    'a.pdf': { preview: october, wait, refuse: 'The database is away.' },
    'b.pdf': {},
  })
  await waitFor(() => expect(said()).toBe('2 statements ready to import'))
  const leaving = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  expect(leaving()).toBe(false)
  await user.click(button('Import 2 statements'))
  await waitFor(() => expect(said()).toBe('Saving 2 statements, 0 done'))
  expect(leaving()).toBe(true)
  go()
  await waitFor(() =>
    expect(said()).toBe(
      '5 transactions added, 2 skipped as duplicates. 1 statement could not be saved',
    ),
  )
  expect(leaving()).toBe(false)
  expect(screen.getByText('The database is away.')).toBeTruthy()

  server['a.pdf'] = { preview: october }
  await user.click(button('Try again'))
  await user.click(await screen.findByRole('button', { name: 'Import 1 statement' }))
  await waitFor(() => expect(said()).toBe('12 transactions added, 2 skipped as duplicates'))
})
