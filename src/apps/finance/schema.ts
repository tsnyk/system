import { z } from 'zod'

import { BANKS, CATEGORY_KINDS, PURCHASE_KINDS, type ImportTarget, type Month } from './types'

// PostgreSQL text cannot hold NUL.
const text = (max: number) =>
  z
    .string()
    .trim()
    .normalize('NFC')
    .max(max, `Use at most ${max} characters.`)
    .refine((s) => !s.includes('\0'), 'This text has an invalid character.')
const currency = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{3}$/, 'Use a three-letter currency like THB.')
  .toUpperCase()
const day = z.iso
  .date('Enter a valid date.')
  .refine((date) => date >= '1990-01-01' && date < '2100-01-01', 'Enter a valid date.')

export const idSchema = z.coerce.number('Not found.').int('Not found.').min(1).max(2_147_483_647)

export const accountSchema = z.strictObject({
  name: text(100).min(1, 'Enter a name for the account.'),
  bank: z.enum(BANKS, 'Choose a bank.'),
  last4: z
    .string()
    .trim()
    .regex(/^(\d{4})?$/, 'Enter only the last four digits of the account number.')
    .nullish()
    .transform((digits) => digits || null),
  currency,
})

export const categorySchema = z.strictObject({
  name: text(60).min(1, 'Enter a name for the category.'),
  kind: z.enum(CATEGORY_KINDS, 'Choose a kind.'),
  keywords: z
    .array(text(100))
    .max(300, 'Use at most 300 keywords.')
    .transform((keywords) => {
      const unique = new Map(keywords.map((keyword) => [keyword.toLowerCase(), keyword]))
      return [...unique.values()].filter(Boolean)
    })
    // One letter would match nearly everything.
    .refine(
      (keywords) => keywords.every((keyword) => keyword.length >= 2),
      'A keyword needs at least two letters.',
    ),
})

const note = text(2000)
  .nullable()
  .transform((value) => value || null)
const optionalId = idSchema.nullish().transform((id) => id ?? null)

export const transactionSchema = z.strictObject({
  accountId: optionalId,
  date: day,
  amount: z
    .string()
    .trim()
    .regex(/^-?\d{1,10}(\.\d{1,2})?$/, 'Enter an amount like 350 or 350.50.')
    .refine((amount) => Number(amount) !== 0, 'The amount cannot be 0.'),
  currency: currency.default('THB'),
  description: text(500).min(1, 'Enter a description.'),
  categoryId: optionalId,
  note: note.default(null),
})
export const transactionPatchSchema = z
  .strictObject({ categoryId: idSchema.nullable().optional(), note: note.optional() })
  .refine(
    (patch) => Object.values(patch).some((value) => value !== undefined),
    'Nothing to change.',
  )

export const slipSchema = z.strictObject({
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount like 350 or 350.50.')
    .refine((amount) => Number(amount) > 0, 'The amount cannot be 0.'),
  date: day,
  payee: text(200).min(1, 'Enter who was paid.'),
  incoming: z.boolean(),
})
export const receiverNameSchema = text(200).min(1, 'Enter a name.')
export const receiverKeySchema = z.string().max(210)
/** At most this many pictures wait at once. */
export const MAX_SLIPS = 5000

export const purchaseRefsSchema = z
  .array(z.strictObject({ kind: z.enum(PURCHASE_KINDS), refId: idSchema }))
  .max(10_000)
  .optional()
export const settingsSchema = z.strictObject({ autoPull: z.boolean() })

// Not a union: its errors would not say what is wrong with the new account.
export const importTargetSchema = z
  .strictObject({ accountId: idSchema.optional(), newAccount: accountSchema.optional() })
  .transform(({ accountId, newAccount }, ctx): ImportTarget => {
    if (accountId !== undefined && !newAccount) return { accountId }
    if (newAccount && accountId === undefined) return { newAccount }
    ctx.addIssue('Choose an account.')
    return z.NEVER
  })

export const monthSchema = z.string().regex(/^(19|20)\d\d-(0[1-9]|1[0-2])$/, 'Use YYYY-MM.')
/** For addresses: anything invalid means the current month. */
export const parseMonth = (value: unknown): Month | undefined => monthSchema.safeParse(value).data

/* ---------------- Transaction list ---------------- */

/** "?category=" in an address means no filter, and a repeated parameter counts once. */
const param = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => {
    const first: unknown = Array.isArray(value) ? value[0] : value
    return first === '' ? undefined : first
  }, schema)

const params = {
  q: param(text(200).default('')),
  account: param(idSchema.optional()),
  category: param(z.union([z.literal('none'), idSchema]).optional()),
  direction: param(z.enum(['in', 'out']).optional()),
  month: param(monthSchema.optional()),
  page: param(z.coerce.number().int().min(1).max(1_000_000).default(1)),
  limit: param(z.coerce.number().int().min(1).max(200).default(50)),
}
/** For the API: a wrong value is an error. */
export const strictTransactionQuerySchema = z.object(params)
/** For pages: a wrong value is ignored. */
export const transactionQuerySchema = z.object({
  q: params.q.catch(''),
  account: params.account.catch(undefined),
  category: params.category.catch(undefined),
  direction: params.direction.catch(undefined),
  month: params.month.catch(undefined),
  page: params.page.catch(1),
  limit: params.limit.catch(50),
})
