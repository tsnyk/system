import type { Payload } from 'payload'

import { UserFacingError } from '@/apps/cms/admin/result'
import { postLocales } from '@/apps/cms/lib/locales'
import type { Post, PostTranslation } from '@/apps/cms/payload-types'

import { generateJson } from './gemini'
import { withAiKey } from './keys'
import { getAiSettings } from './settings'

const INLINE_CODE = 16
const MAX_BATCH_CHARS = 12_000

interface TextNode {
  type: 'text'
  text: string
  format?: number
}

function isTextNode(node: unknown): node is TextNode {
  return (
    typeof node === 'object' && node !== null &&
    (node as { type?: unknown }).type === 'text' &&
    typeof (node as { text?: unknown }).text === 'string'
  )
}

/**
 * Collects the translatable text nodes of a Lexical document (inline code is
 * left alone; code blocks keep their code in `fields`, so they are never visited).
 */
export function collectTextNodes(content: unknown): TextNode[] {
  const out: TextNode[] = []
  const walk = (node: unknown) => {
    if (typeof node !== 'object' || node === null) return
    if (isTextNode(node)) {
      if (node.text.trim() && !((node.format ?? 0) & INLINE_CODE)) out.push(node)
      return
    }
    const children = (node as { children?: unknown }).children
    if (Array.isArray(children)) children.forEach(walk)
    const root = (node as { root?: unknown }).root
    if (root) walk(root)
  }
  walk(content)
  return out
}

/** Splits strings into batches small enough for one request each. */
export function batchStrings(strings: string[], maxChars = MAX_BATCH_CHARS): string[][] {
  const batches: string[][] = []
  let current: string[] = []
  let size = 0
  for (const value of strings) {
    if (current.length && size + value.length > maxChars) {
      batches.push(current)
      current = []
      size = 0
    }
    current.push(value)
    size += value.length
  }
  if (current.length) batches.push(current)
  return batches
}

export type Translator = (strings: string[], from: string, to: string) => Promise<string[]>

export function geminiTranslator(payload: Payload, model: string): Translator {
  return async (strings, from, to) => {
    const result: string[] = []
    for (const batch of batchStrings(strings)) {
      const prompt = [
        `Translate each string in the JSON array below from language "${from}" to language "${to}".`,
        'This is a blog post split into pieces, in order; keep the meaning, tone and any Markdown, URLs, code, names and leading/trailing spaces.',
        `Return {"translations": [...]} with exactly ${batch.length} strings, the i-th translating the i-th input. Do not merge, split or skip items.`,
        '',
        JSON.stringify(batch),
      ].join('\n')
      const out = await withAiKey(payload, (key) =>
        generateJson<{ translations?: unknown }>(key, model, prompt, {
          type: 'OBJECT',
          properties: { translations: { type: 'ARRAY', items: { type: 'STRING' } } },
          required: ['translations'],
        }),
      )
      const translations = out.translations
      if (!Array.isArray(translations) || translations.length !== batch.length) {
        throw new UserFacingError('The model returned a translation that does not line up with the post. Try again or pick another model.')
      }
      result.push(...translations.map(String))
    }
    return result
  }
}

/**
 * Translates the latest saved version of a post into `locale` and stores it,
 * replacing an earlier translation for that language.
 */
export async function translatePost(
  payload: Payload,
  postId: number,
  locale: string,
  translator?: Translator,
): Promise<PostTranslation> {
  const settings = await getAiSettings(payload)
  if (locale === settings.sourceLocale) throw new UserFacingError('The post is already written in this language.')
  if (!postLocales(settings.sourceLocale, settings.locales).includes(locale)) throw new UserFacingError(`"${locale}" is not one of the languages on the AI page.`)
  const post = (await payload.findByID({ collection: 'posts', id: postId, depth: 0, draft: true, overrideAccess: true })) as Post
  const translate = translator ?? geminiTranslator(payload, settings.model)

  const content = post.content ? (structuredClone(post.content) as Post['content']) : null
  const nodes = collectTextNodes(content)
  const head = [post.title, post.excerpt ?? '', post.seo?.title ?? '', post.seo?.description ?? '']
  const strings = [...head, ...nodes.map((node) => node.text)]
  const indexes = strings.map((value, i) => (value.trim() ? i : -1)).filter((i) => i >= 0)
  const translated = await translate(indexes.map((i) => strings[i]!), settings.sourceLocale, locale)
  const out = [...strings]
  indexes.forEach((i, n) => (out[i] = translated[n] ?? strings[i]!))
  nodes.forEach((node, n) => (node.text = out[head.length + n]!))

  const data = {
    post: postId,
    locale,
    title: out[0] || post.title,
    excerpt: out[1] || null,
    metaTitle: out[2] || null,
    metaDescription: out[3] || null,
    content,
    source: 'ai' as const,
    model: translator ? null : settings.model,
    sourceUpdatedAt: post.updatedAt,
  }
  const { docs } = await payload.find({
    collection: 'post-translations',
    where: { and: [{ post: { equals: postId } }, { locale: { equals: locale } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0]
    ? payload.update({ collection: 'post-translations', id: docs[0].id, data, overrideAccess: true, depth: 0 })
    : payload.create({ collection: 'post-translations', data, overrideAccess: true, depth: 0 })
}
