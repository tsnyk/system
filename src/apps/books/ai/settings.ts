import { z } from 'zod'

export const aiSettingsSchema = z.strictObject({
  model: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9._-]+$/, 'Not a valid model id'),
  /** tag a book right after it is added */
  autoTag: z.boolean(),
  /** may create tags that do not exist yet */
  allowNewTags: z.boolean(),
  /** ask about looked-up titles that the rules in `title.ts` cannot decide */
  cleanTitles: z.boolean(),
})
export type BooksAiSettings = z.infer<typeof aiSettingsSchema>

/** `new`: books the AI has not looked at yet. */
export const TAG_SCOPES = ['new', 'all'] as const
export type TagScope = (typeof TAG_SCOPES)[number]

/** One book, or the next batch of a run. A run continues with `after` = the last id it got. */
export const tagRequestSchema = z.union([
  z.strictObject({ id: z.number().int().min(1).max(2_147_483_647) }),
  z.strictObject({ scope: z.enum(TAG_SCOPES), after: z.number().int().min(0).max(2_147_483_647) }),
])
export type TagRequest = z.infer<typeof tagRequestSchema>

export interface TagResponse {
  /** books looked at, and the last one's id; null when the run is over */
  looked: number
  last: number | null
  /** books that got at least one new tag */
  changed: number
}

export interface AiCounts {
  total: number
  untagged: number
}
