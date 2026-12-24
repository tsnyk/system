import { beforeEach, expect, it, vi } from 'vitest'

import { StatementQueue, type StatementServer } from '@/apps/finance/imports/batch-queue'
import { MAX_FILES } from '@/apps/finance/imports/batch-rules'
import type { Account, ImportPreview, ImportTarget } from '@/apps/finance/types'

interface Statement {
  password?: string
  last4?: string | null
  rows: string[]
  importedBefore?: boolean
}

const PASSWORD = { ok: false, error: 'This file needs its password.', code: 'password' } as const
const ACCOUNT = { bank: 'kbank', currency: 'THB', balance: null, balanceOn: null } as const

/** Behaves like the real server, with what is saved in `accounts`. */
let statements: Record<string, Statement>
let accounts: { id: number; name: string; last4: string | null; rows: Set<string> }[]
let calls: string[]
/** answers for one call, by its line in `calls` */
let trouble: Record<string, { ok: false; error: string; code?: string }>
/** a call to these files waits until the test lets it go on */
let held: Record<string, Promise<void>>
let running: number
let signals: AbortSignal[]

const find = (last4: string | null, name?: string) =>
  accounts.find((entry) => entry.last4 === last4 && (last4 !== null || entry.name === name))

async function request<T>(call: string, name: string, signal: AbortSignal, work: () => T) {
  calls.push(call)
  signals.push(signal)
  expect(++running).toBe(1)
  await Promise.race([
    held[name] ?? Promise.resolve(),
    new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve())),
  ])
  running--
  if (signal.aborted) return { ok: false as const, error: 'Could not reach the server.' }
  return trouble[call] ?? work()
}

const server: StatementServer = {
  preview: ({ name }, password, signal, accountId) => {
    const to = accountId === undefined ? '' : ` @${accountId}`
    return request(`read ${name} ${password}`.trim() + to, name, signal, () => {
      const { rows, last4 = '1234', importedBefore, ...statement } = statements[name]
      if (statement.password !== undefined && statement.password !== password) return PASSWORD
      const account = accountId ? accounts.find(({ id }) => id === accountId) : last4 && find(last4)
      const data = {
        statement: { bank: 'kbank', accountLast4: last4, currency: 'THB', rows, warnings: [] },
        accountId: account ? account.id : null,
        duplicates: account ? rows.filter((row) => account.rows.has(row)).length : 0,
        importedBefore: importedBefore
          ? { importId: 9, accountName: 'Salary', createdAt: '2026-12-01T00:00:00Z' }
          : null,
      } as unknown as ImportPreview
      return { ok: true as const, data }
    })
  },
  save: ({ name }, password, target, signal) =>
    request(`save ${name} ${password}`.trim(), name, signal, () => {
      let account
      if ('accountId' in target) account = accounts.find(({ id }) => id === target.accountId)!
      else {
        const { last4, name: title } = target.newAccount
        account = find(last4, title)
        if (!account) {
          account = { id: 100 + accounts.length, name: title, last4, rows: new Set<string>() }
          accounts.push(account)
        }
      }
      const { rows } = statements[name]
      const before = account.rows.size
      rows.forEach((row) => account.rows.add(row))
      const added = account.rows.size - before
      const data = { importId: 1, added, skipped: rows.length - added, accountId: account.id }
      return { ok: true as const, data }
    }),
}

const file = (name: string, content = name) => new File([content], name)
const onSaved = vi.fn()
let queue: StatementQueue

const known = (): Account[] =>
  accounts.map(({ id, name, last4 }) => ({ ...ACCOUNT, id, name, last4, transactions: 0 }))
const one = (name: string) => queue.snapshot().files.find((entry) => entry.name === name)!
const states = () => queue.snapshot().files.map(({ name, state }) => `${name} ${state}`)
const idle = () =>
  vi.waitFor(() => {
    if (queue.snapshot().busy) throw new Error('busy')
  })
async function settled() {
  await new Promise((resolve) => setTimeout(resolve, 5))
  await idle()
}
async function choose(...names: string[]) {
  queue.add(names.map((name) => file(name)))
  await settled()
}
function hold(name: string) {
  let letGo = () => {}
  held[name] = new Promise((resolve) => (letGo = resolve))
  return () => {
    delete held[name]
    letGo()
  }
}
const until = (call: string) => vi.waitFor(() => expect(calls).toContain(call))

beforeEach(() => {
  statements = {
    'a.pdf': { rows: ['1', '2'] },
    'b.pdf': { rows: ['3', '4'] },
    'c.pdf': { rows: ['5'] },
  }
  accounts = [
    { id: 1, name: 'Salary', last4: '1234', rows: new Set() },
    { id: 2, name: 'Savings', last4: '5678', rows: new Set() },
  ]
  calls = []
  signals = []
  trouble = {}
  held = {}
  running = 0
  onSaved.mockReset()
  queue = new StatementQueue(server, { accounts: known(), onSaved })
})

const lock = (passwords: Record<string, string>) => {
  for (const [name, password] of Object.entries(passwords)) statements[name].password = password
}

it('reads the files in order, then saves the ticked ones in order', async () => {
  await choose('b.pdf', 'a.pdf', 'c.pdf')
  expect(states()).toEqual(['b.pdf ready', 'a.pdf ready', 'c.pdf ready'])
  expect(one('a.pdf')).toMatchObject({ selected: true, target: { accountId: 1 } })
  queue.setSelected(one('a.pdf').id, false)
  await queue.save()
  await settled()
  expect(states()).toEqual(['b.pdf saved', 'a.pdf ready', 'c.pdf saved'])
  expect(calls).toEqual([
    'read b.pdf',
    'read a.pdf',
    'read c.pdf',
    'save b.pdf',
    'read c.pdf @1',
    'save c.pdf',
    'read a.pdf @1',
  ])
  expect(one('a.pdf').selected).toBe(false)
  expect(one('b.pdf').result).toMatchObject({ added: 2, skipped: 0 })
  expect(onSaved).toHaveBeenCalledTimes(1)
})

it('does nothing when nothing is ticked', async () => {
  await queue.save()
  expect(onSaved).not.toHaveBeenCalled()
})

it('tries a shared password on every locked file, also on those added later', async () => {
  lock({ 'a.pdf': 'x', 'b.pdf': 'x', 'c.pdf': 'x' })
  await choose('a.pdf', 'b.pdf')
  expect(states()).toEqual(['a.pdf locked', 'b.pdf locked'])
  expect(one('a.pdf').problem).toBeNull()
  queue.unlock(one('a.pdf').id, 'x')
  await settled()
  await choose('c.pdf')
  expect(states()).toEqual(['a.pdf ready', 'b.pdf ready', 'c.pdf ready'])
  expect(calls.slice(2)).toEqual(['read a.pdf x', 'read b.pdf x', 'read c.pdf', 'read c.pdf x'])
  expect(JSON.stringify(queue.snapshot())).not.toContain('"x"')
})

it('tries a shared password on the others even if the first file refuses it', async () => {
  lock({ 'a.pdf': 'own', 'b.pdf': 'x' })
  await choose('a.pdf', 'b.pdf')
  queue.unlock(one('a.pdf').id, 'x')
  await settled()
  expect(states()).toEqual(['a.pdf locked', 'b.pdf ready'])
  expect(one('a.pdf').problem).toBe('This password does not open the file.')
})

it('keeps the shared password when one file has its own', async () => {
  lock({ 'a.pdf': 'x', 'b.pdf': 'own', 'c.pdf': 'x' })
  await choose('a.pdf', 'b.pdf')
  queue.unlock(one('a.pdf').id, 'x')
  await settled()
  expect(one('b.pdf')).toMatchObject({
    state: 'locked',
    problem: 'The password of the other files does not open this one.',
  })
  queue.unlock(one('b.pdf').id, 'own')
  await settled()
  await choose('c.pdf')
  expect(states()).toEqual(['a.pdf ready', 'b.pdf ready', 'c.pdf ready'])
  await queue.save()
  expect(calls.filter((call) => call.startsWith('save'))).toEqual([
    'save a.pdf x',
    'save b.pdf own',
    'save c.pdf x',
  ])
})

it('gives each file its own password without the tick, and shares them once it is set', async () => {
  lock({ 'a.pdf': 'x', 'b.pdf': 'x' })
  queue.setSamePassword(false)
  await choose('a.pdf', 'b.pdf')
  queue.unlock(one('a.pdf').id, 'x')
  await settled()
  expect(states()).toEqual(['a.pdf ready', 'b.pdf locked'])
  queue.setSamePassword(true)
  await settled()
  expect(states()).toEqual(['a.pdf ready', 'b.pdf ready'])
})

it('never sends a wrong password twice', async () => {
  lock({ 'a.pdf': 'x' })
  await choose('a.pdf')
  queue.unlock(one('a.pdf').id, 'wrong')
  await settled()
  queue.unlock(one('a.pdf').id, 'wrong')
  queue.setSamePassword(false)
  queue.setSamePassword(true)
  await settled()
  expect(calls).toEqual(['read a.pdf', 'read a.pdf wrong'])
  expect(one('a.pdf')).toMatchObject({
    state: 'locked',
    problem: 'This password does not open the file.',
  })
})

it('forgets a password when no file needs it', async () => {
  lock({ 'a.pdf': 'x', 'b.pdf': 'x', 'c.pdf': 'x' })
  await choose('a.pdf')
  queue.unlock(one('a.pdf').id, 'x')
  await settled()
  queue.remove(one('a.pdf').id)
  await choose('b.pdf')
  expect(states()).toEqual(['b.pdf locked'])
  queue.unlock(one('b.pdf').id, 'x')
  await settled()
  await queue.save()
  await choose('c.pdf')
  expect(one('c.pdf').state).toBe('locked')
})

it('tells apart what is saved already', async () => {
  accounts[0].rows = new Set(['1', '2', '3'])
  statements['c.pdf'].importedBefore = true
  await choose('a.pdf', 'b.pdf', 'c.pdf')
  expect(states()).toEqual(['a.pdf known', 'b.pdf ready', 'c.pdf known'])
  expect(queue.snapshot().files.map(({ selected }) => selected)).toEqual([false, true, false])
  queue.setSelected(one('a.pdf').id, true) // nothing new in it
  queue.setSelected(one('c.pdf').id, true) // some of its rows were deleted
  await queue.save()
  expect(states()).toEqual(['a.pdf known', 'b.pdf saved', 'c.pdf saved'])
})

it('adds the same file once, and refuses other types and too many files', async () => {
  queue.add([file('a.pdf'), file('a.pdf'), file('notes.docx')])
  await settled()
  expect(states()).toEqual(['a.pdf ready'])
  expect(calls).toEqual(['read a.pdf'])
  expect(queue.snapshot().notice?.message).toBe(
    'notes.docx is not a PDF, CSV or XLSX file. a.pdf was already chosen.',
  )
  // Same name and size, other content.
  queue.add([file('a.pdf', 'b.pdf')])
  await settled()
  expect(states()).toHaveLength(2)
  expect(queue.snapshot().notice).toBeNull()

  const many = Array.from({ length: MAX_FILES }, (_, i) => `${i}.csv`)
  for (const name of many) statements[name] = { rows: [name] }
  await choose(...many)
  expect(states()).toHaveLength(MAX_FILES)
  expect(queue.snapshot().notice?.message).toBe(
    'Only 50 files can be imported at once. 2 files not added.',
  )
})

it('reads statements of one account again when they share rows', async () => {
  statements['b.pdf'].rows = ['2', '3']
  statements['c.pdf'].rows = ['1']
  await choose('a.pdf', 'b.pdf', 'c.pdf')
  await queue.save()
  expect(states()).toEqual(['a.pdf saved', 'b.pdf saved', 'c.pdf known'])
  expect(one('b.pdf').result).toMatchObject({ added: 1, skipped: 1 })
  expect(one('c.pdf').selected).toBe(false)
  expect(calls).not.toContain('save c.pdf')
})

it.each(['9999', null])('creates a new account only once (last digits %s)', async (last4) => {
  statements['a.pdf'].last4 = statements['b.pdf'].last4 = last4
  statements['b.pdf'].rows = ['2', '3']
  await choose('a.pdf', 'b.pdf')
  const target = one('a.pdf').target as Extract<ImportTarget, { newAccount: unknown }>
  if (last4) {
    // A new name does not make it another account.
    queue.setTarget(one('a.pdf').id, { newAccount: { ...target.newAccount, name: 'Trips' } })
  }
  await queue.save()
  expect(accounts).toHaveLength(3)
  expect(one('b.pdf')).toMatchObject({
    state: 'saved',
    target: { accountId: 102 },
    result: { added: 1, skipped: 1 },
  })
  // A file added later goes there too.
  statements['c.pdf'].last4 = last4
  if (last4 === null) accounts[2].rows.add('5')
  await choose('c.pdf')
  expect(one('c.pdf')).toMatchObject({
    state: last4 ? 'ready' : 'known',
    target: { accountId: 102 },
  })
})

it('asks for the duplicates of another account', async () => {
  accounts[0].rows = new Set(['1', '2'])
  accounts[1].rows = new Set(['1'])
  await choose('a.pdf')
  expect(one('a.pdf').state).toBe('known')
  queue.setTarget(one('a.pdf').id, { accountId: 2 })
  await settled()
  expect(calls).toEqual(['read a.pdf', 'read a.pdf @2'])
  expect(one('a.pdf')).toMatchObject({
    state: 'ready',
    selected: true,
    preview: { duplicates: 1, accountId: 2 },
  })
  queue.setTarget(one('a.pdf').id, { accountId: 2 })
  await settled()
  expect(calls).toHaveLength(2)
})

it('goes on after a file that could not be saved', async () => {
  trouble['save a.pdf'] = { ok: false, error: 'Try again.' }
  await choose('a.pdf', 'b.pdf')
  await queue.save()
  expect(states()).toEqual(['a.pdf failed', 'b.pdf saved'])
  expect(one('a.pdf').problem).toBe('Try again.')
  expect(onSaved).toHaveBeenCalledTimes(1)
  trouble = {}
  queue.retry(one('a.pdf').id)
  await settled()
  expect(one('a.pdf')).toMatchObject({ state: 'ready', selected: true, problem: null })
})

it('stops when the session has ended', async () => {
  await choose('a.pdf', 'b.pdf')
  trouble['save a.pdf'] = { ok: false, error: 'Your session has ended.', code: 'session' }
  await queue.save()
  expect(states()).toEqual(['a.pdf failed', 'b.pdf ready'])
  expect(calls).not.toContain('save b.pdf')
  expect(queue.snapshot().notice?.message).toBe('Your session has ended.')
  expect(onSaved).not.toHaveBeenCalled()
})

it('aborts a file that is removed while it is read', async () => {
  hold('a.pdf')
  queue.add([file('a.pdf'), file('b.pdf')])
  await until('read a.pdf')
  expect(queue.snapshot().busy).toBe(true)
  queue.remove(one('a.pdf').id)
  expect(signals[0].aborted).toBe(true)
  await settled()
  expect(states()).toEqual(['b.pdf ready'])
})

it('does not remove a file while it is saved', async () => {
  await choose('a.pdf')
  const letGo = hold('a.pdf')
  const saving = queue.save()
  await until('save a.pdf')
  queue.remove(one('a.pdf').id)
  letGo()
  await saving
  expect(states()).toEqual(['a.pdf saved'])
})

it('puts everything away, and can be used again', async () => {
  lock({ 'a.pdf': 'x', 'c.pdf': 'x' })
  await choose('a.pdf')
  queue.unlock(one('a.pdf').id, 'x')
  await settled()
  hold('b.pdf')
  queue.add([file('b.pdf')])
  await until('read b.pdf')
  queue.reset()
  expect(signals.at(-1)?.aborted).toBe(true)
  expect(queue.snapshot()).toMatchObject({ files: [], samePassword: true, notice: null })
  await choose('c.pdf')
  expect(states()).toEqual(['c.pdf locked'])
})

it('ends a save that is put away halfway', async () => {
  await choose('a.pdf', 'b.pdf')
  hold('a.pdf')
  const saving = queue.save()
  await until('save a.pdf')
  queue.reset()
  await saving
  expect(calls).not.toContain('save b.pdf')
  expect(onSaved).toHaveBeenCalledTimes(1) // it may have been saved
})
