import { z } from 'zod'

import { DEVICE_KINDS, DEVICE_SORTS, DEVICE_STATUSES } from './types'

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
/** A list without blanks and repeats (compared without case). */
const list = <T extends z.ZodType<string>>(item: T, max = 50) =>
  z
    .array(item)
    .max(max, `Use at most ${max} values`)
    .nullish()
    .transform((items) => {
      if (items === null) return []
      if (!items) return items
      const seen = new Set<string>()
      return items.filter((value) => {
        const folded = value.toLowerCase()
        if (!value || seen.has(folded)) return false
        seen.add(folded)
        return true
      })
    })
const optionalDate = z
  .union([
    z.literal(''),
    z.iso.date().refine((date) => date >= '1970-01-01', 'Enter a date after 1970'),
  ])
  .nullish()
  .transform((date) => (date === '' ? null : date))

/** Stable key of a device that reports itself: a serial number, hostname or UUID. */
export const DEVICE_KEY = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$/
export const deviceKeySchema = z
  .string()
  .trim()
  .regex(
    DEVICE_KEY,
    'Use letters, digits and . _ : @ - (at most 200), starting with a letter or digit',
  )

export const ipAddressSchema = z
  .string()
  .trim()
  .pipe(z.union([z.ipv4(), z.ipv6()], { error: 'Enter an IPv4 or IPv6 address' }))
  .transform((ip) => ip.toLowerCase())

/** "aa-bb-cc-dd-ee-ff", "aabb.ccdd.eeff" or "aabbccddeeff" → "AA:BB:CC:DD:EE:FF". */
export function normalizeMac(value: string): string | null {
  const hex = value.trim().replace(/[\s:.-]/g, '')
  if (!/^[0-9A-Fa-f]{12}$/.test(hex)) return null
  return hex.toUpperCase().match(/../g)!.join(':')
}
export const macAddressSchema = z.string().transform((value, ctx) => {
  const mac = normalizeMac(value)
  if (!mac) {
    ctx.addIssue({ code: 'custom', message: 'Enter a MAC address like AA:BB:CC:DD:EE:FF' })
    return z.NEVER
  }
  return mac
})

export const MAX_SPECS_BYTES = 32 * 1024
export const specsSchema = z
  .record(text(100).min(1, 'A name is required'), z.json())
  .refine((specs) => Object.keys(specs).length <= 200, 'Use at most 200 entries')
  .refine((specs) => !JSON.stringify(specs).includes('\\u0000'), 'Invalid character')
  .refine(
    (specs) => Buffer.byteLength(JSON.stringify(specs)) <= MAX_SPECS_BYTES,
    `Specs may be at most ${MAX_SPECS_BYTES / 1024} KB of JSON`,
  )
  .nullish()
  .transform((specs) => (specs === null ? {} : specs))

const fields = {
  key: deviceKeySchema
    .or(z.literal(''))
    .nullish()
    .transform((key) => (key === '' ? null : key)),
  name: text(200).min(1, 'Name is required'),
  kind: z.enum(DEVICE_KINDS).nullish(),
  status: z.enum(DEVICE_STATUSES).nullish(),
  manufacturer: optionalText(200),
  model: optionalText(200),
  serialNumber: optionalText(200),
  os: optionalText(100),
  osVersion: optionalText(100),
  hostname: optionalText(253),
  ipAddresses: list(ipAddressSchema),
  macAddresses: list(macAddressSchema),
  cpu: optionalText(200),
  ram: optionalText(100),
  storage: optionalText(200),
  purchasedOn: optionalDate,
  // A number is fine too, for scripts.
  price: z
    .union([z.number(), z.string()])
    .nullish()
    .transform((price, ctx) => {
      if (price === null || price === undefined) return price
      const amount = String(price).trim()
      if (amount === '') return null
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount)) {
        ctx.addIssue({ code: 'custom', message: 'Enter an amount like 32900 or 32900.50' })
        return z.NEVER
      }
      return amount
    }),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, 'Use a three-letter code like THB')
    .toUpperCase()
    .nullish(),
  shop: optionalText(200),
  warrantyUntil: optionalDate,
  location: optionalText(200),
  owner: optionalText(200),
  notes: optionalText(20_000),
  tags: list(text(100)),
  specs: specsSchema,
}

/** POST /devices, and the form. */
export const deviceCreateSchema = z.strictObject(fields)
/** PUT /devices/:id: the whole device; what is left out is cleared. */
export const deviceReplaceSchema = deviceCreateSchema
/** PATCH /devices/:id: only what is sent changes. */
export const devicePatchSchema = z
  .strictObject(fields)
  .partial()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), 'Nothing to change')
/**
 * PUT /devices/by-key/:key: what a device reports about itself. Only what is sent changes, so
 * what was entered by hand (price, owner…) stays. The key comes from the address; a new device
 * is named after its hostname, or its key, unless a name is sent.
 */
export const deviceReportSchema = z.strictObject(fields).omit({ key: true }).partial()

export const deviceIdSchema = z.coerce.number().int().min(1).max(2_147_483_647)

/** "?status=" in an address means no filter. */
const filter = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

export const deviceListSchema = z.object({
  q: text(200).default(''),
  kind: filter(z.enum(DEVICE_KINDS)),
  status: filter(z.enum(DEVICE_STATUSES)),
  manufacturer: filter(text(200)),
  location: filter(text(200)),
  owner: filter(text(200)),
  tag: filter(text(100)),
  sort: z.enum(DEVICE_SORTS).default('recent'),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(48),
})
