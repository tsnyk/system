import { describe, expect, it, vi } from 'vitest'

import { GeminiError, generateJson, listModels } from '@/apps/cms/admin/services/ai/gemini'
import { batchStrings, collectTextNodes } from '@/apps/cms/admin/services/ai/translate'

describe('collectTextNodes', () => {
  it('finds text in nested nodes but skips inline code and blocks', () => {
    const doc = {
      root: {
        type: 'root',
        children: [
          { type: 'paragraph', children: [{ type: 'text', text: 'Hello ' }, { type: 'text', text: 'x()', format: 16 }] },
          { type: 'list', children: [{ type: 'listitem', children: [{ type: 'link', children: [{ type: 'text', text: 'link' }] }] }] },
          { type: 'block', fields: { blockType: 'code', code: 'const a = 1' } },
          { type: 'paragraph', children: [{ type: 'text', text: '   ' }] },
        ],
      },
    }
    expect(collectTextNodes(doc).map((n) => n.text)).toEqual(['Hello ', 'link'])
  })
})

describe('batchStrings', () => {
  it('splits by size and keeps order', () => {
    expect(batchStrings(['aaaa', 'bb', 'cccc', 'd'], 6)).toEqual([['aaaa', 'bb'], ['cccc', 'd']])
    expect(batchStrings(['toolongforone'], 4)).toEqual([['toolongforone']])
  })
})

describe('gemini client', () => {
  it('sends the key in a header and parses JSON output', async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({ candidates: [{ content: { parts: [{ text: '{"translations":["Hallo"]}' }] } }] }),
    )
    const out = await generateJson<{ translations: string[] }>('k1', 'gemini-4-hydrogen', 'p', {}, fetchImpl as never)
    expect(out.translations).toEqual(['Hallo'])
    const [url, init] = fetchImpl.mock.calls[0]!
    expect(url).toContain('/models/gemini-4-hydrogen:generateContent')
    expect(url).not.toContain('k1')
    expect((init!.headers as Record<string, string>)['x-goog-api-key']).toBe('k1')
  })

  it('marks rate limits as retryable with another key, but not a missing model', async () => {
    const fail = (status: number) => async () => Response.json({ error: { message: 'nope' } }, { status })
    await expect(generateJson('k', 'm', 'p', {}, fail(429) as never)).rejects.toMatchObject({ tryNextKey: true })
    await expect(generateJson('k', 'm', 'p', {}, fail(404) as never)).rejects.toMatchObject({ tryNextKey: false })
    expect(new GeminiError('API key not valid', 400).tryNextKey).toBe(true)
  })

  it('lists only models that can generate content', async () => {
    const fetchImpl = async () =>
      Response.json({
        models: [
          { name: 'models/gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] },
        ],
      })
    expect(await listModels('k', fetchImpl as never)).toEqual([{ id: 'gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen' }])
  })
})
