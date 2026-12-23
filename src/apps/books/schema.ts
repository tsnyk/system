import { z } from 'zod'

import { validateIsbn } from './isbn'
import { BOOK_SORTS, MATCH_TYPES, PROVIDER_IDS, TERM_KINDS } from './types'
import { validateExternalUrl } from './url'

// PostgreSQL text cannot hold NUL.
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !s.includes('\0'), 'Invalid character')
/** Optional text: blank is stored as null. */
const optionalText = (max: number) =>
  text(max)
    .nullish()
    .transform((value) => (value === '' ? null : value))
const textList = z
  .array(text(500))
  .max(50)
  .nullish()
  .transform((items) => items && items.filter(Boolean))

/** Name of a category or tag. */
const termName = z
  .string()
  .normalize('NFC')
  .trim()
  .max(100, 'Names can have at most 100 characters')
  .refine((s) => !s.includes('\0'), 'Invalid character')
export const termNameSchema = termName.min(1, 'Name is required')
export const termInputSchema = z.strictObject({ name: termNameSchema })
export const termKindSchema = z.enum(TERM_KINDS)

const webUrl = text(2048).refine(
  (url) => validateExternalUrl(url, null).ok,
  'Must be a public http(s) address',
)

const provider = z.enum(PROVIDER_IDS)

const fields = {
  title: text(500).min(1, 'Title is required'),
  isbn13: optionalText(32),
  isbn10: optionalText(32),
  barcode: optionalText(32),
  subtitle: optionalText(500),
  originalTitle: optionalText(500),
  alternativeTitles: textList,
  series: optionalText(500),
  volumeNumber: optionalText(32),
  authors: textList,
  translators: textList,
  publisher: optionalText(300),
  originalPublisher: optionalText(300),
  language: optionalText(16),
  originalLanguage: optionalText(16),
  publicationDate: optionalText(32),
  edition: optionalText(200),
  format: optionalText(64),
  pageCount: z.number().int().min(1).max(100_000).nullish(),
  description: optionalText(20_000),
  coverImageUrl: z
    .union([z.literal(''), webUrl])
    .nullish()
    // Plain http images are blocked on an https page.
    .transform((url) => (url === '' ? null : url?.replace(/^http:/i, 'https:'))),
  genres: textList,
  subjects: textList,
  country: optionalText(64),
  price: z
    .string()
    .trim()
    .regex(/^(\d{1,10}(\.\d{1,2})?)?$/, 'Enter an amount like 115 or 115.50')
    .nullish()
    .transform((price) => (price === '' ? null : price)),
  purchasedOn: z
    .union([z.literal(''), z.iso.date().refine((date) => date >= '1900-01-01', 'Too long ago')])
    .nullish()
    .transform((date) => (date === '' ? null : date)),
  category: termName.nullish().transform((name) => (name === '' ? null : name)),
  tags: z
    .array(termName)
    .max(50, 'A book can have at most 50 tags')
    .nullish()
    .transform((names) => names && names.filter(Boolean)),
  metadataSources: z
    .record(
      text(64),
      z.object({ providerId: provider, providerName: text(100), url: webUrl.optional() }),
    )
    .nullish(),
  matchConfidence: z.number().min(0).max(100).nullish(),
  matchType: z.enum([...MATCH_TYPES, 'manual']).nullish(),
}

/** Checks the ISBN fields and stores both forms, so they can never disagree. */
function resolveIsbn<T extends { isbn13?: string | null; isbn10?: string | null }>(
  book: T,
  ctx: z.RefinementCtx,
): T {
  if (book.isbn13 === undefined && book.isbn10 === undefined) return book
  let resolved: { isbn13: string | null; isbn10: string | null } = { isbn13: null, isbn10: null }
  for (const key of ['isbn13', 'isbn10'] as const) {
    const value = book[key]
    if (!value) continue
    const result = validateIsbn(value)
    if (!result.valid) {
      ctx.addIssue({ code: 'custom', path: [key], message: result.validationMessage })
    } else if (resolved.isbn13 && resolved.isbn13 !== result.isbn13) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: 'isbn10 and isbn13 are different books',
      })
    } else {
      resolved = { isbn13: result.isbn13, isbn10: result.isbn10 }
    }
  }
  return { ...book, ...resolved }
}

export const bookCreateSchema = z.strictObject(fields).transform(resolveIsbn)
export const bookPatchSchema = z
  .strictObject(fields)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, 'Nothing to change')
  .transform(resolveIsbn)

const wishFields = {
  title: fields.title,
  isbn13: fields.isbn13.transform((value, ctx) => {
    if (!value) return value
    const { isbn13, validationMessage } = validateIsbn(value)
    if (isbn13) return isbn13
    ctx.addIssue({ code: 'custom', message: validationMessage })
    return z.NEVER
  }),
  authors: fields.authors,
  series: fields.series,
  volumeNumber: fields.volumeNumber,
  publisher: fields.publisher,
  coverImageUrl: fields.coverImageUrl,
  price: fields.price,
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, 'Use a three-letter code like THB')
    .toUpperCase()
    .nullish(),
  url: optionalText(2048).refine(
    (url) => !url || validateExternalUrl(url, null).ok,
    'Enter a full web address, starting with https://',
  ),
  notes: optionalText(20_000),
}
export const wishCreateSchema = z.strictObject(wishFields)
export const wishPatchSchema = z
  .strictObject(wishFields)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, 'Nothing to change')

export const bookIdSchema = z.coerce.number().int().min(1).max(2_147_483_647)

/** `?category=` (a form's "any") means no filter. */
const filter = (schema: z.ZodType<string>) =>
  schema.optional().transform((value) => value || undefined)

export const bookListSchema = z.object({
  q: text(200).default(''),
  category: filter(termName),
  tag: filter(termName),
  series: filter(text(500)),
  author: filter(text(500)),
  publisher: filter(text(300)),
  language: filter(text(16)),
  sort: z.enum(BOOK_SORTS).default('recent'),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(48),
})

const requestId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)
const providers = z.array(provider).max(PROVIDER_IDS.length).optional()

export const isbnSearchSchema = z.strictObject({
  isbn: z.string().max(64),
  requestId,
  options: z
    .strictObject({
      providers,
      includeInternational: z.boolean().optional(),
      bypassNegativeCache: z.boolean().optional(),
    })
    .optional(),
})

export const linkSearchSchema = z.strictObject({
  requestId,
  url: text(2048).min(1, 'Link is required'),
  isbn: z.string().max(64).optional(),
})

export const titleSearchSchema = z.strictObject({
  requestId,
  title: text(300).min(1, 'Title is required'),
  author: text(200).optional(),
  publisher: text(200).optional(),
  volume: text(16).optional(),
  isbn: z.string().max(64).optional(),
  providers,
})
