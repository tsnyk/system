'use server'

import { revalidatePath } from 'next/cache'

import { adminAction, type ActionResult } from '@/apps/cms/admin/result'
import { idSchema, localeSchema } from '@/apps/cms/admin/schemas'
import { listModels, type GeminiModel } from '@/apps/cms/admin/services/ai/gemini'
import { deleteAiKey, saveAiKey, withAiKey, type AiKeySummary } from '@/apps/cms/admin/services/ai/keys'
import { saveAiSettings, type AiSettingsValues } from '@/apps/cms/admin/services/ai/settings'
import { translatePost } from '@/apps/cms/admin/services/ai/translate'
import {
  deletePostTranslation,
  savePostTranslation,
  toTranslationSummary,
  type TranslationSummary,
} from '@/apps/cms/admin/services/ai/translations'

/** The keys are shown in the CMS and in Books. */
function revalidateKeys() {
  revalidatePath('/-/cms/ai')
  revalidatePath('/-/books/ai')
}

export async function saveAiKeyAction(id: number | null, values: unknown): Promise<ActionResult<AiKeySummary>> {
  return adminAction(async (ctx) => {
    const key = await saveAiKey(ctx, id === null ? null : idSchema.parse(id), values)
    revalidateKeys()
    return key
  })
}

export async function deleteAiKeyAction(id: number): Promise<ActionResult> {
  return adminAction(async (ctx) => {
    await deleteAiKey(ctx, idSchema.parse(id))
    revalidateKeys()
    return undefined
  })
}

export async function saveAiSettingsAction(values: unknown): Promise<ActionResult<AiSettingsValues>> {
  return adminAction(async (ctx) => {
    const settings = await saveAiSettings(ctx.payload, values)
    revalidatePath('/-/cms', 'layout')
    return settings
  })
}

/** Models available to the first working key. */
export async function listAiModelsAction(): Promise<ActionResult<GeminiModel[]>> {
  return adminAction((ctx) => withAiKey(ctx.payload, (key) => listModels(key)))
}

export async function translatePostAction(
  postId: number,
  locale: string,
): Promise<ActionResult<TranslationSummary>> {
  return adminAction(async (ctx) =>
    toTranslationSummary(await translatePost(ctx.payload, idSchema.parse(postId), localeSchema.parse(locale))),
  )
}

export async function savePostTranslationAction(
  postId: number,
  locale: string,
  values: unknown,
): Promise<ActionResult<TranslationSummary>> {
  return adminAction((ctx) => savePostTranslation(ctx, idSchema.parse(postId), locale, values))
}

export async function deletePostTranslationAction(id: number): Promise<ActionResult> {
  return adminAction(async (ctx) => {
    await deletePostTranslation(ctx, idSchema.parse(id))
    return undefined
  })
}
