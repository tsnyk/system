'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/auth/session'

import { deleteAccount, saveAccount } from './db/accounts'
import { applyKeywords, deleteCategory, saveCategory } from './db/categories'
import { deleteImport } from './db/imports'
import { matchPurchase, removePurchase, saveSettings } from './db/purchases'
import { addSlips, ignoreSlip, renameReceiver, updateSlip } from './db/slips'
import { addTransaction, deleteTransaction, updateTransaction } from './db/transactions'
import { logError, userMessage } from './errors'
import { BANK_LABEL } from './labels'
import {
  accountSchema,
  categorySchema,
  idSchema,
  purchaseRefsSchema,
  receiverKeySchema,
  receiverNameSchema,
  settingsSchema,
  slipSchema,
  transactionPatchSchema,
  transactionSchema,
} from './schema'
import { findSlipsInImmich } from './slips/immich'
import { readWaitingSlips } from './slips/worker'
import { syncPurchases } from './sync'
import type {
  Account,
  AccountInput,
  Category,
  CategoryInput,
  FinanceResult,
  FinanceSettings,
  PurchaseKind,
  SlipInput,
  Transaction,
  TransactionInput,
} from './types'

/** `run` answers null or false when what it should change is gone. */
async function financeAction<T>(
  what: string,
  run: () => Promise<T | null | false>,
): Promise<FinanceResult<T>> {
  try {
    const session = await getSession()
    if (session.status !== 'ok') {
      return { ok: false, error: 'Your session has ended. Sign in again.' }
    }
    const data = await run()
    if (data === null || data === false) {
      return { ok: false, error: `This ${what} no longer exists.` }
    }
    revalidatePath('/-/finance', 'layout')
    return { ok: true, data: data as T }
  } catch (error) {
    const message = userMessage(error)
    if (message) return { ok: false, error: message }
    logError('action_failed', error)
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

// Arguments come from the browser, so they are validated here whatever their declared type.

const optionalId = idSchema.nullable()

export async function saveAccountAction(
  id: number | null,
  input: AccountInput,
): Promise<FinanceResult<Account>> {
  return financeAction('account', () =>
    saveAccount(optionalId.parse(id), accountSchema.parse(input)),
  )
}

export async function deleteAccountAction(id: number): Promise<FinanceResult<true>> {
  return financeAction('account', () => deleteAccount(idSchema.parse(id)))
}

export async function saveCategoryAction(
  id: number | null,
  input: CategoryInput,
): Promise<FinanceResult<Category>> {
  return financeAction('category', () =>
    saveCategory(optionalId.parse(id), categorySchema.parse(input)),
  )
}

export async function deleteCategoryAction(id: number): Promise<FinanceResult<true>> {
  return financeAction('category', () => deleteCategory(idSchema.parse(id)))
}

export async function applyKeywordsAction(): Promise<FinanceResult<number>> {
  return financeAction('category', applyKeywords)
}

export async function addTransactionAction(
  input: TransactionInput,
): Promise<FinanceResult<Transaction>> {
  return financeAction('transaction', () => addTransaction(transactionSchema.parse(input)))
}

export async function updateTransactionAction(
  id: number,
  patch: { categoryId?: number | null; note?: string | null },
): Promise<FinanceResult<Transaction>> {
  return financeAction('transaction', () =>
    updateTransaction(idSchema.parse(id), transactionPatchSchema.parse(patch)),
  )
}

export async function deleteTransactionAction(id: number): Promise<FinanceResult<true>> {
  return financeAction('transaction', () => deleteTransaction(idSchema.parse(id)))
}

export async function deleteImportAction(id: number): Promise<FinanceResult<true>> {
  return financeAction('import', () => deleteImport(idSchema.parse(id)))
}

export async function pullPurchasesAction(
  refs?: { kind: PurchaseKind; refId: number }[],
): Promise<FinanceResult<number>> {
  return financeAction(
    'purchase',
    async () => (await syncPurchases(purchaseRefsSchema.parse(refs) ?? 'all')).added,
  )
}

export async function removePurchaseAction(id: number): Promise<FinanceResult<true>> {
  return financeAction('purchase', () => removePurchase(idSchema.parse(id)))
}

export async function matchPurchaseAction(
  purchaseId: number,
  transactionId: number | null,
): Promise<FinanceResult<true>> {
  return financeAction('purchase', () =>
    matchPurchase(idSchema.parse(purchaseId), optionalId.parse(transactionId)),
  )
}

export async function saveSettingsAction(input: FinanceSettings): Promise<FinanceResult<true>> {
  return financeAction('setting', async () => {
    await saveSettings(settingsSchema.parse(input))
    return true
  })
}

export async function findSlipsAction(): Promise<FinanceResult<{ queued: number }>> {
  return financeAction('slip', async () => {
    const result = await findSlipsInImmich()
    readWaitingSlips()
    return result
  })
}

/** Without an id: every slip that is ready. */
export async function addSlipsAction(
  id: number | null,
): Promise<FinanceResult<{ added: number; linked: number }>> {
  return financeAction('slip', () =>
    addSlips(
      optionalId.parse(id),
      ({ payee, bank }) => payee ?? (bank ? `${BANK_LABEL[bank]} slip` : 'Slip'),
    ),
  )
}

export async function updateSlipAction(id: number, input: SlipInput): Promise<FinanceResult<true>> {
  return financeAction('slip', () => updateSlip(idSchema.parse(id), slipSchema.parse(input)))
}

export async function ignoreSlipAction(id: number): Promise<FinanceResult<true>> {
  return financeAction('slip', () => ignoreSlip(idSchema.parse(id)))
}

export async function renameReceiverAction(
  key: string,
  name: string,
): Promise<FinanceResult<true>> {
  return financeAction('receiver', () =>
    renameReceiver(receiverKeySchema.parse(key), receiverNameSchema.parse(name)),
  )
}
