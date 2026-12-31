'use client'

import { PencilIcon, SparklesIcon, Trash2Icon } from '@/components/icons'
import { useState } from 'react'

import type { TranslationSummary } from '@/apps/cms/admin/services/ai/translations'
import { languageName } from '@/apps/cms/lib/locales'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'

import { ConfirmDialog } from '../confirm-dialog'
import type { PostTranslations } from './use-post-translations'

/** What is translated and what is not. The text itself is edited with the language switcher. */
export function TranslationsPanel({
  postUpdatedAt,
  locales,
  sourceLocale,
  translations,
  sourceDirty,
  onEdit,
}: {
  postUpdatedAt: string
  /** Every language but the source. */
  locales: string[]
  sourceLocale: string
  translations: PostTranslations
  /** The editor has unsaved changes: AI translates the last saved version. */
  sourceDirty: boolean
  onEdit: (locale: string) => void
}) {
  const { byLocale, dirty, translating, translate, remove } = translations
  const [deleting, setDeleting] = useState<TranslationSummary | null>(null)

  return (
    <Card>
      <CardContent className="flex flex-col divide-y">
        <p className="pb-3 text-sm text-muted-foreground">
          Written in <strong>{languageName(sourceLocale)}</strong>. AI translates the last saved version
          {sourceDirty && <span className="animate-pop text-amber-600 dark:text-amber-400"> — save first to include your latest edits</span>}.
          Serve a language with <code className="text-xs">?locale=</code> on the Content API.
        </p>
        {locales.map((locale) => {
          const t = byLocale.get(locale)
          const outdated = t?.sourceUpdatedAt && new Date(t.sourceUpdatedAt) < new Date(postUpdatedAt)
          return (
            <div key={locale} className="flex animate-item flex-wrap items-center gap-3 py-3 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {languageName(locale)} <span className="font-mono text-xs text-muted-foreground">{locale}</span>
                  {t ? (
                    <Badge key={t.source} variant={t.source === 'ai' ? 'info-light' : 'success-light'} size="sm" className="animate-pop">
                      {t.source === 'ai' ? 'AI' : 'Edited'}
                    </Badge>
                  ) : (
                    <Badge key="none" variant="secondary" size="sm" className="animate-pop">
                      Not translated
                    </Badge>
                  )}
                  {dirty[locale] && (
                    <Badge variant="secondary" size="sm" className="animate-pop">
                      Unsaved changes
                    </Badge>
                  )}
                  {outdated && (
                    <Badge variant="warning-light" size="sm" className="animate-pop">
                      Outdated
                    </Badge>
                  )}
                </p>
                {t && (
                  <p key={t.updatedAt} className="animate-pop truncate text-xs text-muted-foreground">
                    {t.title} · <LocalTime value={t.updatedAt} relative />
                    {t.model && ` · ${t.model}`}
                  </p>
                )}
              </div>
              <div className="flex gap-1">
                <Button type="button" size="sm" variant={t ? 'outline' : 'default'} disabled={translating !== null || dirty[locale]} onClick={() => void translate(locale)}>
                  {translating === locale ? <Spinner /> : <SparklesIcon className="animate-pop" />} {t ? 'Re-translate' : 'Translate'}
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Edit ${locale}`} onClick={() => onEdit(locale)}>
                  <PencilIcon />
                </Button>
                {t && (
                  <Button type="button" variant="ghost" size="icon-sm" className="animate-pop" aria-label={`Delete ${locale}`} onClick={() => setDeleting(t)}>
                    <Trash2Icon />
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </CardContent>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete the ${deleting ? languageName(deleting.locale) : ''} translation?`}
        description="The post itself is not affected."
        confirmLabel="Delete"
        destructive
        onConfirm={() => (deleting ? remove(deleting) : undefined)}
      />
    </Card>
  )
}
