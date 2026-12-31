'use client'

import { useCallback, useState } from 'react'
import { toast } from 'sonner'

import { deletePostTranslationAction, translatePostAction } from '@/apps/cms/admin/actions/ai'
import type { TranslationSummary } from '@/apps/cms/admin/services/ai/translations'
import { languageName } from '@/apps/cms/lib/locales'

/** The translations of one post, shared by the language switcher and the Translations tab. */
export function usePostTranslations(postId: number | null, initial: TranslationSummary[]) {
  const [items, setItems] = useState(initial)
  /** Goes up when the stored text was replaced from outside its editor, which then has to reload. */
  const [revisions, setRevisions] = useState<Record<string, number>>({})
  const [dirty, setDirtyMap] = useState<Record<string, boolean>>({})
  const [translating, setTranslating] = useState<string | null>(null)

  const reload = (locale: string) =>
    setRevisions((current) => ({ ...current, [locale]: (current[locale] ?? 0) + 1 }))

  const upsert = (item: TranslationSummary) =>
    setItems((list) => [...list.filter((t) => t.locale !== item.locale), item])

  const setDirty = useCallback((locale: string, value: boolean) => {
    setDirtyMap((current) =>
      Boolean(current[locale]) === value ? current : { ...current, [locale]: value },
    )
  }, [])

  const translate = async (locale: string) => {
    if (postId === null) return
    setTranslating(locale)
    const result = await translatePostAction(postId, locale)
    setTranslating(null)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    upsert(result.data)
    reload(locale)
    toast.success(`Translated into ${languageName(locale)}`)
  }

  const remove = async (item: TranslationSummary) => {
    const result = await deletePostTranslationAction(item.id)
    if (!result.ok) {
      toast.error(result.error)
      return false
    }
    setItems((list) => list.filter((t) => t.id !== item.id))
    reload(item.locale)
    toast.success('Translation deleted')
    return true
  }

  return {
    byLocale: new Map(items.map((t) => [t.locale, t])),
    revisions,
    dirty,
    anyDirty: Object.values(dirty).some(Boolean),
    translating,
    upsert,
    setDirty,
    translate,
    remove,
  }
}

export type PostTranslations = ReturnType<typeof usePostTranslations>
