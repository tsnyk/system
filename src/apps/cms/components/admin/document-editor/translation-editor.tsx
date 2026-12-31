'use client'

import { SparklesIcon } from '@/components/icons'
import { useEffect, useImperativeHandle, useState, type Ref } from 'react'
import { toast } from 'sonner'

import { savePostTranslationAction } from '@/apps/cms/admin/actions/ai'
import type { TranslationSummary } from '@/apps/cms/admin/services/ai/translations'
import type { MediaSummary } from '@/apps/cms/admin/services/media'
import { RichTextEditor } from '@/apps/cms/components/editor/rich-text-editor'
import { languageName } from '@/apps/cms/lib/locales'
import { LocalTime } from '@/components/local-time'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { ConfirmDialog } from '../confirm-dialog'

export interface TranslationEditorHandle {
  save: () => Promise<boolean>
}

export interface TranslationEditorProps {
  ref?: Ref<TranslationEditorHandle>
  postId: number
  locale: string
  sourceLocale: string
  /** Only seeds the fields: remount (change `key`) to load other text. */
  translation: TranslationSummary | undefined
  media: MediaSummary[]
  /** The post has unsaved changes: AI translates the last saved version. */
  sourceDirty: boolean
  /** AI is working on some language. */
  busy: boolean
  /** AI is working on this language. */
  translating: boolean
  onTranslate: () => Promise<void>
  onSaved: (translation: TranslationSummary) => void
  onDirtyChange: (locale: string, dirty: boolean) => void
}

/** The text of a post in one language. Everything else (slug, image, tags…) belongs to the post itself. */
export function TranslationEditor({
  ref,
  postId,
  locale,
  sourceLocale,
  translation,
  media,
  sourceDirty,
  busy,
  translating,
  onTranslate,
  onSaved,
  onDirtyChange,
}: TranslationEditorProps) {
  const [values, setValues] = useState(() => ({
    title: translation?.title ?? '',
    excerpt: translation?.excerpt ?? '',
    metaTitle: translation?.metaTitle ?? '',
    metaDescription: translation?.metaDescription ?? '',
    content: translation?.content ?? null,
  }))
  const [saved, setSaved] = useState(values)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const dirty = values !== saved && JSON.stringify(values) !== JSON.stringify(saved)
  useEffect(() => onDirtyChange(locale, dirty), [locale, dirty, onDirtyChange])

  const set = (patch: Partial<typeof values>) => setValues((current) => ({ ...current, ...patch }))

  const save = async () => {
    const result = await savePostTranslationAction(postId, locale, values)
    if (!result.ok) {
      setErrors(result.fieldErrors ?? {})
      toast.error(result.fieldErrors ? 'Some fields need attention.' : result.error)
      return false
    }
    setErrors({})
    // What was sent, not what is on screen: typing during the save stays unsaved.
    setSaved(values)
    onSaved(result.data)
    toast.success(`${languageName(locale)} saved`)
    return true
  }
  useImperativeHandle(ref, () => ({ save }))

  const id = (name: string) => `translation-${locale}-${name}`
  const text = (name: 'title' | 'excerpt' | 'metaTitle' | 'metaDescription') => ({
    id: id(name),
    lang: locale,
    value: values[name],
    'aria-invalid': Boolean(errors[name]) || undefined,
    onChange: (event: { target: { value: string } }) => set({ [name]: event.target.value }),
  })
  const error = (name: string) => (
    <FieldError errors={[errors[name] ? { message: errors[name] } : undefined]} />
  )
  const name = languageName(locale)
  const source = languageName(sourceLocale)

  return (
    <div
      inert={translating}
      className="mx-auto grid w-full max-w-[1280px] min-w-0 flex-1 gap-6 px-4 pt-6 pb-12 transition-opacity inert:opacity-60 md:px-6 lg:grid-cols-3"
    >
      <FieldGroup className="min-w-0 gap-4 lg:col-span-2">
        <Field data-invalid={Boolean(errors.title) || undefined}>
          <FieldLabel htmlFor={id('title')} className="sr-only">
            {name} title
          </FieldLabel>
          <Input
            placeholder={`${name} title`}
            className="h-auto border-none bg-transparent px-0 py-1 text-3xl font-semibold tracking-tight shadow-none focus-visible:ring-0 md:text-4xl dark:bg-transparent"
            {...text('title')}
          />
          {error('title')}
        </Field>
        <Field data-invalid={Boolean(errors.excerpt) || undefined}>
          <FieldLabel htmlFor={id('excerpt')}>Excerpt</FieldLabel>
          <Textarea rows={2} {...text('excerpt')} />
          {error('excerpt')}
        </Field>
        <div lang={locale}>
          <RichTextEditor
            initialValue={values.content as never}
            onChange={(content) => set({ content })}
            media={media}
            invalid={Boolean(errors.content)}
          />
          {error('content')}
        </div>
      </FieldGroup>

      <aside className="flex min-w-0 flex-col gap-4">
        <Card size="sm">
          <CardHeader>
            <CardTitle>{name} version</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm text-muted-foreground">
            {translation ? (
              <p>
                Last saved <LocalTime value={translation.updatedAt} relative />.
              </p>
            ) : (
              <p>Nothing saved yet. Until then, readers get the {source} text.</p>
            )}
            <p>
              Saved text is live at once if the post is published. The slug, images and tags are
              shared with {source}.
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => (translation || dirty ? setConfirming(true) : void onTranslate())}
            >
              {translating ? <Spinner /> : <SparklesIcon />}
              Translate from {source}
            </Button>
            {sourceDirty && (
              <p className="animate-pop text-warning">
                AI uses the last saved {source} text. Save it first to include your latest edits.
              </p>
            )}
          </CardContent>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardTitle>SEO</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup className="gap-4">
              <Field data-invalid={Boolean(errors.metaTitle) || undefined}>
                <FieldLabel htmlFor={id('metaTitle')}>Meta title</FieldLabel>
                <Input
                  placeholder={values.title || 'Defaults to the title'}
                  {...text('metaTitle')}
                />
                {error('metaTitle')}
              </Field>
              <Field data-invalid={Boolean(errors.metaDescription) || undefined}>
                <FieldLabel htmlFor={id('metaDescription')}>Meta description</FieldLabel>
                <Textarea
                  rows={3}
                  placeholder={values.excerpt || 'Defaults to the excerpt'}
                  {...text('metaDescription')}
                />
                {error('metaDescription')}
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </aside>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Replace the ${name} text?`}
        description={`AI translates the ${source} text again. Your ${name} text is overwritten.`}
        confirmLabel="Replace"
        onConfirm={() => {
          void onTranslate()
        }}
      />
    </div>
  )
}
