import { z } from 'zod'

import { wishCreateSchema as bookWishCreateSchema } from '@/apps/books/schema'
import { daySchema, itemWishCreateSchema } from '@/apps/items/schema'

import { WISH_SORTS } from './query'
import { WISH_KINDS } from './types'

export const wishKindSchema = z.enum(WISH_KINDS)

export const wishListSchema = z.object({
  q: z.string().trim().max(200).default(''),
  /** "?kind=" means both */
  kind: z.preprocess((value) => value || undefined, wishKindSchema.optional()),
  sort: z.enum(WISH_SORTS).default('recent'),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(48),
})

/** `kind`, and next to it the fields that a wish of this kind has. */
export const wishCreateSchema = z.discriminatedUnion('kind', [
  bookWishCreateSchema.extend({ kind: z.literal('book') }),
  itemWishCreateSchema.extend({ kind: z.literal('item') }),
])

export const wishGotSchema = z.strictObject({ purchasedOn: daySchema.optional() })
