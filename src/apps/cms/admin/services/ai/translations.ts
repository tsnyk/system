import type { AdminContext } from '@/apps/cms/admin/context'
import { localeSchema, richTextSchema, translationFormSchema } from '@/apps/cms/admin/schemas'
import { normalizeRichTextForSave, richTextForEditor } from '@/apps/cms/admin/services/rich-text'
import type { PostTranslation } from '@/apps/cms/payload-types'

export interface TranslationSummary {
  id: number
  locale: string
  title: string
  excerpt: string
  metaTitle: string
  metaDescription: string
  content: unknown
  source: 'ai' | 'manual'
  model: string | null
  updatedAt: string
  /** Post `updatedAt` when this was translated. */
  sourceUpdatedAt: string | null
}

function toSummary(doc: PostTranslation): TranslationSummary {
  return {
    id: doc.id,
    locale: doc.locale,
    title: doc.title,
    excerpt: doc.excerpt ?? '',
    metaTitle: doc.metaTitle ?? '',
    metaDescription: doc.metaDescription ?? '',
    content: richTextForEditor(doc.content ?? null),
    source: doc.source === 'ai' ? 'ai' : 'manual',
    model: doc.model ?? null,
    updatedAt: doc.updatedAt,
    sourceUpdatedAt: doc.sourceUpdatedAt ?? null,
  }
}

export { toSummary as toTranslationSummary }

export async function listPostTranslations(ctx: AdminContext, postId: number): Promise<TranslationSummary[]> {
  const { docs } = await ctx.payload.find({
    collection: 'post-translations',
    where: { post: { equals: postId } },
    sort: 'locale',
    depth: 0,
    pagination: false,
    user: ctx.user,
    overrideAccess: false,
  })
  return docs.map(toSummary)
}

export async function savePostTranslation(
  ctx: AdminContext,
  postId: number,
  locale: string,
  values: unknown,
): Promise<TranslationSummary> {
  const lang = localeSchema.parse(locale)
  const input = translationFormSchema.parse(values)
  const content = input.content === undefined ? undefined : normalizeRichTextForSave(richTextSchema.parse(input.content))
  const data = {
    post: postId,
    locale: lang,
    title: input.title,
    excerpt: input.excerpt || null,
    metaTitle: input.metaTitle || null,
    metaDescription: input.metaDescription || null,
    ...(content === undefined ? {} : { content: content as PostTranslation['content'] }),
    source: 'manual' as const,
  }
  const common = { depth: 0, user: ctx.user, overrideAccess: false } as const
  const { docs } = await ctx.payload.find({
    collection: 'post-translations',
    where: { and: [{ post: { equals: postId } }, { locale: { equals: lang } }] },
    limit: 1,
    ...common,
  })
  const doc = docs[0]
    ? await ctx.payload.update({ collection: 'post-translations', id: docs[0].id, data, ...common })
    : await ctx.payload.create({ collection: 'post-translations', data, ...common })
  return toSummary(doc)
}

export async function deletePostTranslation(ctx: AdminContext, id: number) {
  await ctx.payload.delete({ collection: 'post-translations', id, user: ctx.user, overrideAccess: false })
}
