import type { Payload } from 'payload'

import { aiSettingsFormSchema } from '@/apps/cms/admin/schemas'
import { DEFAULT_AI_MODEL } from '@/apps/cms/globals/AiSettings'

export { DEFAULT_AI_MODEL }

export interface AiSettingsValues {
  model: string
  sourceLocale: string
  locales: string[]
}

export async function getAiSettings(payload: Payload): Promise<AiSettingsValues> {
  const doc = await payload.findGlobal({ slug: 'ai-settings', depth: 0, overrideAccess: true })
  const locales = Array.isArray(doc.locales) ? doc.locales.filter((l): l is string => typeof l === 'string') : []
  return {
    model: doc.model || DEFAULT_AI_MODEL,
    sourceLocale: doc.sourceLocale || 'en',
    locales,
  }
}

export async function saveAiSettings(payload: Payload, values: unknown): Promise<AiSettingsValues> {
  const input = aiSettingsFormSchema.parse(values)
  const locales = [...new Set(input.locales)].filter((l) => l !== input.sourceLocale)
  await payload.updateGlobal({
    slug: 'ai-settings',
    data: { model: input.model, sourceLocale: input.sourceLocale, locales },
    overrideAccess: true,
  })
  return { model: input.model, sourceLocale: input.sourceLocale, locales }
}
