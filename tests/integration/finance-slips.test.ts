import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { Pool } from 'pg'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addSlipsAction,
  deleteTransactionAction,
  ignoreSlipAction,
  renameReceiverAction,
  updateSlipAction,
} from '@/apps/finance/actions'
import { deleteImport, saveImport } from '@/apps/finance/db/imports'
import { closeFinancePool, getFinancePool } from '@/apps/finance/db/pool'
import {
  finishReading,
  getReceiver,
  getSlips,
  listReceivers,
  nextWaiting,
  queueAssets,
  queueUpload,
} from '@/apps/finance/db/slips'
import { transactionQuerySchema } from '@/apps/finance/schema'
import { listTransactions } from '@/apps/finance/service'
import type { SlipData, StatementRow } from '@/apps/finance/types'
import { uploadSlip } from '@/apps/finance/slips/upload'

const clerk = vi.hoisted(() => ({ userId: null as string | null }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: clerk.userId }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
// The queue is worked through by the tests themselves.
vi.mock('@/apps/finance/slips/worker', () => ({
  readWaitingSlips: vi.fn(),
  slipProblem: () => null,
}))

const slipsDir = mkdtempSync(path.join(tmpdir(), 'slips-'))
let pool: Pool

beforeAll(async () => {
  process.env.SLIPS_DIR = slipsDir
  const admin = new Pool({ connectionString: process.env.DATABASE_URL })
  await admin.query('DROP SCHEMA IF EXISTS finance CASCADE')
  await admin.end()
  pool = await getFinancePool()
})
afterAll(closeFinancePool)
beforeEach(async () => {
  await pool.query('TRUNCATE finance.accounts, finance.slips, finance.transactions CASCADE')
  clerk.userId = 'user_allowed01'
})

const data = (patch: Partial<SlipData> = {}): SlipData => ({
  bank: 'kbank',
  amount: '350.00',
  date: '2026-11-05',
  time: '10:32',
  reference: null,
  payee: 'Sample Shop',
  ...patch,
})
let count = 0
async function slip(read: SlipData | null) {
  await queueUpload(`key-${++count}`, 'slip.jpg', 'x.webp')
  const { id } = (await nextWaiting())!
  await finishReading(id, read)
  return id
}
const row = (amount: string, time: string | null, patch: Partial<StatementRow> = {}) => ({
  date: '2026-11-05',
  time,
  amount,
  balance: null,
  type: null,
  description: 'From the bank',
  channel: null,
  ...patch,
})
const importRows = (rows: StatementRow[]) =>
  saveImport(
    { newAccount: { name: 'Main', bank: 'kbank', last4: '7890', currency: 'THB' } },
    'nov.pdf',
    {
      bank: 'kbank',
      accountLast4: '7890',
      currency: 'THB',
      from: null,
      to: null,
      openingBalance: null,
      closingBalance: null,
      rows,
      warnings: [],
    },
    `hash-${++count}`,
  )
const transactions = async () =>
  (await listTransactions(transactionQuerySchema.parse({}))).transactions
const state = async () => {
  const { waiting, ready, incomplete, linked } = await getSlips(1)
  return { waiting, ready, incomplete, linked }
}

describe('payments are never counted twice', () => {
  it('links a slip to the row of a statement that is already there', async () => {
    await importRows([row('-350.00', '10:33'), row('-350.00', '18:00')])
    await slip(data())
    expect(await state()).toEqual({ waiting: 0, ready: 0, incomplete: 0, linked: 1 })
    expect(await transactions()).toHaveLength(2)
  })

  it('adds a slip, and the statement that comes later takes its place', async () => {
    await slip(data())
    expect(await addSlipsAction(null)).toEqual({ ok: true, data: { added: 1, linked: 0 } })
    const [made] = await transactions()
    expect(made).toMatchObject({ amount: '-350.00', time: '10:32', description: 'Sample Shop' })
    await pool.query("UPDATE finance.transactions SET note = 'gift'")

    const { importId } = await importRows([row('-350.00', '10:33'), row('-99.00', '12:00')])
    const after = await transactions()
    expect(after).toHaveLength(2)
    expect(after.find(({ amount }) => amount === '-350.00')).toMatchObject({
      description: 'From the bank',
      note: 'gift',
      source: 'statement',
    })
    expect((await state()).linked).toBe(1)

    // Undoing the import must not lose the payment.
    await deleteImport(importId!)
    expect(await state()).toMatchObject({ ready: 1, linked: 0 })
  })

  it('uses a payment that arrived between reading and adding', async () => {
    await slip(data())
    await importRows([row('-350.00', '10:33')])
    expect(await addSlipsAction(null)).toEqual({ ok: true, data: { added: 0, linked: 1 } })
    expect(await transactions()).toHaveLength(1)
  })

  it('knows the same transfer in another picture', async () => {
    await slip(data({ reference: 'ABC123' }))
    await slip(data({ reference: 'abc123' }))
    await slip(data())
    expect((await state()).ready).toBe(1)
    await slip(data({ reference: 'OTHER1' })) // two payments in one minute
    expect((await state()).ready).toBe(2)
  })

  it('offers a slip again when its transaction is deleted', async () => {
    await slip(data())
    await addSlipsAction(null)
    const [{ id }] = await transactions()
    await deleteTransactionAction(id)
    expect((await state()).ready).toBe(1)
  })
})

describe('slips that need the user', () => {
  it('can be completed, turned around and ignored', async () => {
    const id = await slip(null)
    expect(await state()).toMatchObject({ ready: 0, incomplete: 1 })
    expect(await addSlipsAction(null)).toEqual({ ok: true, data: { added: 0, linked: 0 } })
    const input = { amount: '20', date: '2026-11-06', payee: 'Friend', incoming: true }
    expect(await updateSlipAction(id, input)).toEqual({ ok: true, data: true })
    await addSlipsAction(id)
    expect((await transactions())[0]).toMatchObject({ amount: '20.00', description: 'Friend' })

    const other = await slip(null)
    expect(await ignoreSlipAction(other)).toEqual({ ok: true, data: true })
    expect((await state()).incomplete).toBe(0)
  })

  it('drops photos of Immich that are no slips, and never looks at them again', async () => {
    const photo = { key: 'photo', id: '00000000-0000-4000-8000-000000000001', fileName: 'cat.jpg' }
    expect(await queueAssets([photo])).toBe(1)
    await finishReading((await nextWaiting())!.id, null)
    expect(await state()).toEqual({ waiting: 0, ready: 0, incomplete: 0, linked: 0 })
    expect(await queueAssets([photo])).toBe(0)
  })
})

describe('by receiver', () => {
  it('groups, sums, renames and joins; later slips follow the new name', async () => {
    await slip(data())
    await slip(data({ time: '11:00', amount: '50.00', payee: 'SAMPLE SHOP' }))
    await slip(data({ time: '12:00', payee: 'Sampel Shop' }))
    await slip(data({ time: '13:00', payee: null }))
    expect((await listReceivers('')).map(({ key, slips, total }) => [key, slips, total])).toEqual([
      ['to:sample shop', 2, '400.00'],
      ['none', 1, '350.00'],
      ['to:sampel shop', 1, '350.00'],
    ])
    expect(await renameReceiverAction('to:sampel shop', 'Sample Shop')).toMatchObject({ ok: true })
    await slip(data({ time: '14:00', payee: 'Sampel Shop' }))
    expect(await getReceiver('to:sample shop', 1)).toMatchObject({ total: 4, name: 'Sample Shop' })
    expect(await listReceivers('SAMPLE')).toHaveLength(1)
    expect(await getReceiver('to:nobody', 1)).toBeNull()
  })
})

describe('upload', () => {
  const send = (body: Uint8Array, headers: Record<string, string> = {}) =>
    uploadSlip(
      new Request('https://cms.test/-/finance/slips/upload?name=1234567890.png', {
        method: 'POST',
        body: new Uint8Array(body),
        headers: { origin: 'https://cms.test', ...headers },
      }),
    )
  const picture = () =>
    sharp({ create: { width: 60, height: 90, channels: 3, background: '#fff' } })
      .png()
      .toBuffer()

  it('keeps a picture once, under a name without the account number', async () => {
    const image = await picture()
    expect(await (await send(image)).json()).toEqual({ ok: true, known: false })
    expect(await (await send(image)).json()).toEqual({ ok: true, known: true })
    expect(readdirSync(slipsDir)).toHaveLength(1)
    const { rows } = await pool.query('SELECT file_name FROM finance.slips')
    expect(rows).toEqual([{ file_name: 'x7890.png' }])
  })

  it('refuses strangers, other sites and other files', async () => {
    const image = await picture()
    expect((await send(image, { origin: 'https://evil.test' })).status).toBe(403)
    expect((await send(new TextEncoder().encode('hello'))).status).toBe(415)
    clerk.userId = null
    expect((await send(image)).status).toBe(401)
    expect(await addSlipsAction(null)).toMatchObject({ ok: false })
  })
})

describe('reading a slip again', () => {
  const again = (id: number) =>
    pool.query("UPDATE finance.slips SET state = 'waiting' WHERE id = $1", [id])
  const get = async (id: number) =>
    (
      await pool.query(
        'SELECT state, bank, amount, payee, transaction_id AS "transactionId" FROM finance.slips WHERE id = $1',
        [id],
      )
    ).rows[0]

  it('replaces what was read badly', async () => {
    const id = await slip(data({ amount: null, payee: 'Smudge' }))
    await again(id)
    await finishReading(id, data())
    expect(await get(id)).toMatchObject({ amount: '350.00', payee: 'Sample Shop' })
  })

  it('keeps what the user has entered', async () => {
    const id = await slip(data({ bank: 'bay', amount: null, payee: null }))
    await updateSlipAction(id, {
      amount: '99.00',
      date: '2026-11-05',
      payee: 'Friend',
      incoming: false,
    })
    await again(id)
    await finishReading(id, data({ bank: 'truemoney' }))
    expect(await get(id)).toMatchObject({
      state: 'open',
      bank: 'truemoney',
      amount: '99.00',
      payee: 'Friend',
    })
  })

  it('stays with its transaction, whatever is read', async () => {
    await importRows([row('-350.00', '10:33')])
    const id = await slip(data({ payee: null }))
    const before = await get(id)
    expect(before.state).toBe('linked')
    await again(id)
    await finishReading(id, null)
    expect(await get(id)).toEqual(before)
    await again(id)
    await finishReading(id, data())
    expect(await get(id)).toEqual({ ...before, payee: 'Sample Shop' })
  })
})
