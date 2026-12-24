import { z } from 'zod'

import { ITEM_CATEGORIES, ITEM_CONDITIONS, ITEM_SORTS, ITEM_STATUSES } from './types'

// PostgreSQL text cannot hold NUL.
const text = (max: number) =>
  z
    .string()
    .trim()
    .normalize('NFC')
    .max(max, `Use at most ${max} characters`)
    .refine((s) => !s.includes('\0'), 'Invalid character')
/** Optional text: blank is stored as null. */
const optionalText = (max: number) =>
  text(max)
    .nullish()
    .transform((value) => (value === '' ? null : value))
const textList = z
  .array(text(200))
  .max(50, 'Use at most 50 values')
  .nullish()
  .transform((items) => (items === null ? [] : items && [...new Set(items.filter(Boolean))]))
/** YYYY-MM-DD */
export const daySchema = z.iso
  .date()
  .refine((date) => date >= '1900-01-01', 'Enter a date after 1900')
const optionalDate = z
  .union([z.literal(''), daySchema])
  .nullish()
  .transform((date) => (date === '' ? null : date))

const isWebUrl = (value: string) => /^https?:\/\/[^/]/i.test(value) && URL.canParse(value)

/** The names saveImage() generates; nothing else is ever read from or attached. */
export const IMAGE_FILE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/

const fields = {
  name: text(300).min(1, 'Name is required'),
  category: z.enum(ITEM_CATEGORIES).nullish(),
  status: z.enum(ITEM_STATUSES).nullish(),
  series: optionalText(200),
  characters: textList,
  brand: optionalText(200),
  store: optionalText(200),
  storeUrl: optionalText(2048).refine(
    (url) => !url || isWebUrl(url),
    'Enter a full web address, starting with https://',
  ),
  orderNumber: optionalText(100),
  quantity: z.number().int().min(1, 'Must be at least 1').max(10_000).nullish(),
  price: z
    .string()
    .trim()
    .regex(/^(\d{1,10}(\.\d{1,2})?)?$/, 'Enter an amount like 350 or 350.50')
    .nullish()
    .transform((price) => (price === '' ? null : price)),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, 'Use a three-letter code like THB')
    .toUpperCase()
    .nullish(),
  purchasedOn: optionalDate,
  releaseOn: optionalDate,
  condition: z.enum(ITEM_CONDITIONS).nullish(),
  location: optionalText(200),
  barcode: optionalText(64),
  tags: textList,
  notes: optionalText(20_000),
  images: z
    .array(z.string().regex(IMAGE_FILE, 'Unknown photo'))
    .max(30, 'Use at most 30 photos')
    .refine((files) => new Set(files).size === files.length, 'A photo was added twice')
    .optional(),
}

export const itemCreateSchema = z.strictObject(fields)
export const itemPatchSchema = z
  .strictObject(fields)
  .partial()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), 'Nothing to change')

/** An item on the wishlist: its status is what puts it there, so it is not up to the caller. */
export const itemWishCreateSchema = itemCreateSchema.omit({ status: true })
export const itemWishPatchSchema = itemWishCreateSchema
  .partial()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), 'Nothing to change')

export const itemIdSchema = z.coerce.number().int().min(1).max(2_147_483_647)

/** "?status=" in an address means no filter. */
const filter = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

export const itemListSchema = z.object({
  q: text(200).default(''),
  category: filter(z.enum(ITEM_CATEGORIES)),
  status: filter(z.enum(ITEM_STATUSES)),
  series: filter(text(200)),
  store: filter(text(200)),
  sort: z.enum(ITEM_SORTS).default('recent'),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(48),
})
