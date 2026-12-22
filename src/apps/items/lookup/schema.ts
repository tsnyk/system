import { z } from 'zod'

import { normalizeBarcode } from './barcode'

const barcode = z
  .string()
  .max(64)
  .transform((text) => normalizeBarcode(text))

export const lookupSchema = z.union([
  // First: a pasted link may come without a barcode, or with one that is not finished.
  z.object({ url: z.string().trim().min(1).max(2048), barcode: barcode.nullish() }),
  z.object({
    url: z.undefined().optional(),
    barcode: barcode.refine((code) => code !== null, 'Not a barcode'),
    again: z.boolean().optional(),
  }),
])

export const lookupPhotoSchema = z.object({ url: z.string().min(1).max(2048) })
