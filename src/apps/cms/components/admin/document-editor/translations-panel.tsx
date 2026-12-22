'use client'

import { LanguagesIcon, PencilIcon, SparklesIcon, Trash2Icon } from '@/components/icons'
import Link from 'next/link'
import { useState } from 'react'
import { toast } from 'sonner'

import { deletePostTranslationAction, savePostTranslationAction, translatePostAction } from '@/apps/cms/admin/actions/ai'
import type { TranslationSummary } from '@/apps/cms/admin/services/ai/translations'
import type { MediaSummary } from '@/apps/cms/admin/services/media'
import { RichTextEditor } from '@/apps/cms/components/editor/rich-text-editor'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { ConfirmDialog } from '../confirm-dialog'

function languageName(code: string) {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

interface EditSheetProps {
  open: boolean
  postId: number
  /** Kept after closing, so the content does not change while the sheet slides out. */
  locale: string | null
  translation: TranslationSummary | undefined
  media: MediaSummary[]
  onOpenChange: (open: boolean) => void
  onSaved: (t: TranslationSummary) => void
}

function EditSheet({ open, ...props }: EditSheetProps) {
  return (
    <Sheet open={open} onOpenChange={props.onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        {/* The popup unmounts when closed, so each opening starts from the saved translation. */}
        <EditForm key={props.locale} {...props} />
      </SheetContent>
    </Sheet>
  )
}

function EditForm({ postId, locale, translation, media, onOpenChange, onSaved }: Omit<EditSheetProps, 'open'>) {
  const [title, setTitle] = useState(translation?.title ?? '')
  const [excerpt, setExcerpt] = useState(translation?.excerpt ?? '')
  const [metaTitle, setMetaTitle] = useState(translation?.metaTitle ?? '')
  const [metaDescription, setMetaDescription] = useState(translation?.metaDescription ?? '')
  const [content, setContent] = useState<unknown>(translation?.content ?? null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!locale) return
    setSaving(true)
    const result = await savePostTranslationAction(postId, locale, { title, excerpt, metaTitle, metaDescription, content })
    setSaving(false)
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {})
      if (!result.fieldErrors) toast.error(result.error)
      return
    }
    toast.success('Translation saved')
    onSaved(result.data)
    onOpenChange(false)
  }

  const err = (name: string) => [errors[name] ? { message: errors[name] } : undefined]

  return (
    <>
      <SheetHeader>
        <SheetTitle>{locale ? languageName(locale) : ''} translation</SheetTitle>
        <SheetDescription>Edits here are kept until you translate with AI again.</SheetDescription>
      </SheetHeader>
      <FieldGroup className="px-4">
        <Field data-invalid={Boolean(errors.title) || undefined}>
          <FieldLabel htmlFor="tr-title">Title</FieldLabel>
          <Input id="tr-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <FieldError errors={err('title')} />
        </Field>
        <Field>
          <FieldLabel htmlFor="tr-excerpt">Excerpt</FieldLabel>
          <Textarea id="tr-excerpt" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel>Content</FieldLabel>
          <RichTextEditor initialValue={content as never} onChange={setContent} media={media} />
          <FieldError errors={err('content')} />
        </Field>
        <Field>
          <FieldLabel htmlFor="tr-meta-title">SEO title</FieldLabel>
          <Input id="tr-meta-title" value={metaTitle} onChange={(e) => setMetaTitle(e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="tr-meta-desc">SEO description</FieldLabel>
          <Textarea id="tr-meta-desc" value={metaDescription} onChange={(e) => setMetaDescription(e.target.value)} />
        </Field>
      </FieldGroup>
      <SheetFooter>
        <Button onClick={save} disabled={saving}>
          {saving && <Spinner />} Save translation
        </Button>
      </SheetFooter>
    </>
  )
}

export function TranslationsPanel({
  postId,
  postUpdatedAt,
  locales,
  sourceLocale,
  initial,
  media,
  dirty,
}: {
  postId: number
  postUpdatedAt: string
  locales: string[]
  sourceLocale: string
  initial: TranslationSummary[]
  media: MediaSummary[]
  /** The editor has unsaved changes: AI translates the last saved version. */
  dirty: boolean
}) {
  const [translations, setTranslations] = useState(initial)
  const [busy, setBusy] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [deleting, setDeleting] = useState<TranslationSummary | null>(null)
  const byLocale = new Map(translations.map((t) => [t.locale, t]))
  const all = [...new Set([...locales, ...translations.map((t) => t.locale)])]

  const upsert = (t: TranslationSummary) =>
    setTranslations((list) => [...list.filter((x) => x.locale !== t.locale), t])

  const edit = (locale: string) => {
    setEditing(locale)
    setEditOpen(true)
  }

  const translate = async (locale: string) => {
    setBusy(locale)
    const result = await translatePostAction(postId, locale)
    setBusy(null)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    upsert(result.data)
    toast.success(`Translated into ${languageName(locale)}`)
  }

  if (all.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 text-sm text-muted-foreground">
          <p>No languages set up yet. Add the languages to translate into on the AI page.</p>
          <Button variant="outline" size="sm" render={<Link href="/cms/ai" />}>
            <LanguagesIcon /> AI settings
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardContent className="flex stagger flex-col divide-y">
        <p className="pb-3 text-sm text-muted-foreground">
          Written in <strong>{languageName(sourceLocale)}</strong>. AI translates the last saved version
          {dirty && <span className="animate-pop text-amber-600 dark:text-amber-400"> — save first to include your latest edits</span>}.
          Serve a language with <code className="text-xs">?locale=</code> on the Content API.
        </p>
        {all.map((locale) => {
          const t = byLocale.get(locale)
          const outdated = t?.sourceUpdatedAt && new Date(t.sourceUpdatedAt) < new Date(postUpdatedAt)
          return (
            <div key={locale} className="flex animate-item flex-wrap items-center gap-3 py-3 last:pb-0">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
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
                <Button size="sm" variant={t ? 'outline' : 'default'} disabled={busy !== null} onClick={() => translate(locale)}>
                  {busy === locale ? <Spinner /> : <SparklesIcon className="animate-pop" />} {t ? 'Re-translate' : 'Translate'}
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${locale}`} onClick={() => edit(locale)}>
                  <PencilIcon />
                </Button>
                {t && (
                  <Button variant="ghost" size="icon-sm" className="animate-pop" aria-label={`Delete ${locale}`} onClick={() => setDeleting(t)}>
                    <Trash2Icon />
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </CardContent>
      <EditSheet
        open={editOpen}
        postId={postId}
        locale={editing}
        translation={editing ? byLocale.get(editing) : undefined}
        media={media}
        onOpenChange={setEditOpen}
        onSaved={upsert}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete the ${deleting ? languageName(deleting.locale) : ''} translation?`}
        description="The post itself is not affected."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleting) return
          const result = await deletePostTranslationAction(deleting.id)
          if (!result.ok) {
            toast.error(result.error)
            return false
          }
          setTranslations((list) => list.filter((x) => x.id !== deleting.id))
          toast.success('Translation deleted')
        }}
      />
    </Card>
  )
}
