import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { translatePost } from '@/apps/cms/admin/services/ai/translate'
import { createContentApi } from '@/apps/cms/content-api/router'

import { bootPayload, create, lexical } from '../../helpers/payload'

const READ_KEY = 'read-secret-current-0123456789abcdefghijklmn'
let payload: Payload
let postId: number

/** Fake translator: uppercases and tags with the target language. */
const fake = async (strings: string[], _from: string, to: string) => strings.map((s) => `[${to}] ${s.toUpperCase()}`)

beforeAll(async () => {
  payload = await bootPayload()
  await payload.updateGlobal({
    slug: 'ai-settings',
    data: { model: 'gemini-4-hydrogen', sourceLocale: 'en', locales: ['de', 'ja'] },
    overrideAccess: true,
  })
  const post = await create(payload, {
    collection: 'posts',
    data: {
      title: 'Hello world',
      slug: 'hello-world',
      excerpt: 'Short',
      content: lexical('First paragraph', 'Second'),
      _status: 'published',
      publishedAt: new Date(Date.now() - 60_000).toISOString(),
    },
  })
  postId = post.id
})

describe('AI translation', () => {
  it('defaults the model to gemini-4-hydrogen', async () => {
    const fresh = await payload.findGlobal({ slug: 'ai-settings', overrideAccess: true })
    expect(fresh.model).toBe('gemini-4-hydrogen')
  })

  it('translates title, excerpt and every text node, and replaces on re-translate', async () => {
    const first = await translatePost(payload, postId, 'de', fake)
    expect(first.title).toBe('[de] HELLO WORLD')
    expect(first.excerpt).toBe('[de] SHORT')
    expect(JSON.stringify(first.content)).toContain('[de] FIRST PARAGRAPH')
    const again = await translatePost(payload, postId, 'de', fake)
    expect(again.id).toBe(first.id)
  })

  it('rejects languages that are not configured', async () => {
    await expect(translatePost(payload, postId, 'fr', fake)).rejects.toThrow(/not one of the languages/)
  })

  it('always allows Thai, but not the language the post is written in', async () => {
    const thai = await translatePost(payload, postId, 'th', fake)
    expect(thai.title).toBe('[th] HELLO WORLD')
    await payload.delete({ collection: 'post-translations', id: thai.id, overrideAccess: true })
    await expect(translatePost(payload, postId, 'en', fake)).rejects.toThrow(/already written/)
  })

  it('serves translations from the Content API with ?locale=', async () => {
    const api = createContentApi({
      getPayload: async () => payload,
      getConfig: () => ({
        baseUrl: 'https://cms.test',
        readSecrets: [READ_KEY],
        previewSecrets: [],
        rateLimitPerMinute: 1000,
        authFailuresPerMinute: 1000,
        cacheMaxAge: 60,
      }),
    })
    const get = async (path: string) => {
      const url = new URL(`https://cms.test/-/cms/api/v1/${path}`)
      const segments = url.pathname.replace(/^\/-\/cms\/api\/v1\/?/, '').split('/').filter(Boolean)
      const res = await api(new Request(url, { headers: { authorization: `Bearer ${READ_KEY}` } }), segments)
      return res.json()
    }
    const de = await get('posts/hello-world?locale=de')
    expect(de.data).toMatchObject({ title: '[de] HELLO WORLD', locale: 'de', locales: ['en', 'de'] })
    const ja = await get('posts/hello-world?locale=ja')
    expect(ja.data).toMatchObject({ title: 'Hello world', locale: 'en' })
    const plain = await get('posts/hello-world')
    expect(plain.data.title).toBe('Hello world')
    expect(plain.data.locale).toBeUndefined()
    const list = await get('posts?locale=de')
    expect(list.data[0].title).toBe('[de] HELLO WORLD')
  })

  it('deletes translations with their post', async () => {
    await payload.delete({ collection: 'posts', id: postId, overrideAccess: true })
    const { totalDocs } = await payload.count({ collection: 'post-translations', overrideAccess: true })
    expect(totalDocs).toBe(0)
  })
})
