import type { Payload } from 'payload'

import type { AdminContext } from '@/apps/cms/admin/context'
import { UserFacingError } from '@/apps/cms/admin/result'
import { aiKeyFormSchema } from '@/apps/cms/admin/schemas'
import { MAX_AI_KEYS } from '@/apps/cms/collections/AiKeys'
import { decryptSecret, encryptSecret } from '@/lib/secret-box'
import type { AiKey } from '@/apps/cms/payload-types'

import { GeminiError } from './gemini'

export { MAX_AI_KEYS }

/** A key as the admin UI sees it: never includes the key itself. */
export interface AiKeySummary {
  id: number
  name: string
  hint: string
  enabled: boolean
  lastUsedAt: string | null
  lastError: string | null
}

function toSummary(doc: AiKey): AiKeySummary {
  return {
    id: doc.id,
    name: doc.name,
    hint: doc.hint ?? '',
    enabled: doc.enabled ?? true,
    lastUsedAt: doc.lastUsedAt ?? null,
    lastError: doc.lastError ?? null,
  }
}

export async function listAiKeys(ctx: Pick<AdminContext, 'payload'>): Promise<AiKeySummary[]> {
  const { docs } = await ctx.payload.find({
    collection: 'ai-keys',
    depth: 0,
    pagination: false,
    sort: 'createdAt',
    overrideAccess: true,
  })
  return docs.map(toSummary)
}

export async function saveAiKey(ctx: AdminContext, id: number | null, values: unknown): Promise<AiKeySummary> {
  const input = aiKeyFormSchema.parse(values)
  if (id === null && !input.key) throw new UserFacingError('Please fix the highlighted fields.', { key: 'Paste a Gemini API key' })
  if (id === null) {
    const { totalDocs } = await ctx.payload.count({ collection: 'ai-keys', overrideAccess: true })
    if (totalDocs >= MAX_AI_KEYS) throw new UserFacingError(`You can add at most ${MAX_AI_KEYS} keys.`)
  }
  const data: Record<string, unknown> = { name: input.name, enabled: input.enabled }
  if (input.key) {
    data.keyEncrypted = encryptSecret(input.key)
    data.hint = input.key.slice(-4)
    data.lastError = null
  }
  // tokenEncrypted is closed to field-level access, so the write runs with overrideAccess.
  const doc =
    id === null
      ? await ctx.payload.create({ collection: 'ai-keys', data: data as never, overrideAccess: true })
      : await ctx.payload.update({ collection: 'ai-keys', id, data: data as never, overrideAccess: true })
  return toSummary(doc)
}

export async function deleteAiKey(ctx: AdminContext, id: number) {
  await ctx.payload.delete({ collection: 'ai-keys', id, overrideAccess: true })
}

/**
 * Runs `fn` with each enabled key in turn until one succeeds. Keys that are
 * rate limited or rejected are skipped (and the error recorded on them).
 */
export async function withAiKey<T>(payload: Payload, fn: (key: string) => Promise<T>): Promise<T> {
  const { docs } = await payload.find({
    collection: 'ai-keys',
    where: { enabled: { not_equals: false } },
    depth: 0,
    pagination: false,
    sort: 'createdAt',
    overrideAccess: true,
  })
  const keys = docs as (AiKey & { keyEncrypted?: string | null })[]
  if (keys.length === 0) throw new UserFacingError('Add a Gemini API key on the AI page first.')
  let lastError: unknown
  for (const doc of keys) {
    if (!doc.keyEncrypted) continue
    let key: string
    try {
      key = decryptSecret(doc.keyEncrypted)
    } catch {
      lastError = new UserFacingError(`Key "${doc.name}" can't be decrypted (PAYLOAD_SECRET changed?). Re-enter it.`)
      continue
    }
    try {
      const result = await fn(key)
      await payload.update({
        collection: 'ai-keys',
        id: doc.id,
        data: { lastUsedAt: new Date().toISOString(), lastError: null },
        overrideAccess: true,
      })
      return result
    } catch (error) {
      lastError = error
      if (!(error instanceof GeminiError)) throw error
      await payload.update({
        collection: 'ai-keys',
        id: doc.id,
        data: { lastError: error.message.slice(0, 500) },
        overrideAccess: true,
      })
      if (!error.tryNextKey) break
    }
  }
  if (lastError instanceof GeminiError) throw new UserFacingError(`Gemini: ${lastError.message}`)
  if (lastError instanceof Error) throw lastError
  throw new UserFacingError('No usable Gemini API key.')
}
