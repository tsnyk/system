/**
 * Minimal Gemini REST client (generativelanguage.googleapis.com, v1beta).
 * Keys go in the `x-goog-api-key` header, never in the URL.
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta'

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'GeminiError'
  }

  /** Worth retrying with another key: rate limited, quota, bad/blocked key, server error. */
  get tryNextKey(): boolean {
    return this.status === 429 || this.status === 401 || this.status === 403 || this.status >= 500 ||
      /API_KEY|api key/i.test(this.message)
  }
}

type FetchLike = typeof fetch

async function call(fetchImpl: FetchLike, key: string, url: string, init: RequestInit = {}) {
  let res: Response
  try {
    res = await fetchImpl(url, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key, ...init.headers },
      signal: init.signal ?? AbortSignal.timeout(120_000),
    })
  } catch (error) {
    throw new GeminiError(`Could not reach Gemini: ${error instanceof Error ? error.message : String(error)}`, 503)
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (!res.ok) {
    const detail = (body?.error as { message?: string } | undefined)?.message ?? res.statusText
    throw new GeminiError(detail, res.status)
  }
  return body ?? {}
}

export interface GeminiModel {
  id: string
  displayName: string
}

export async function listModels(key: string, fetchImpl: FetchLike = fetch): Promise<GeminiModel[]> {
  const models: GeminiModel[] = []
  let pageToken = ''
  for (let page = 0; page < 10; page++) {
    const body = await call(fetchImpl, key, `${BASE}/models?pageSize=1000${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`)
    for (const model of (body.models as Record<string, unknown>[] | undefined) ?? []) {
      const methods = (model.supportedGenerationMethods as string[] | undefined) ?? []
      if (!methods.includes('generateContent')) continue
      const id = String(model.name ?? '').replace(/^models\//, '')
      if (id) models.push({ id, displayName: String(model.displayName ?? id) })
    }
    pageToken = String(body.nextPageToken ?? '')
    if (!pageToken) break
  }
  return models.sort((a, b) => a.id.localeCompare(b.id))
}

/** Asks for a JSON response matching `schema` and returns it parsed. */
export async function generateJson<T>(
  key: string,
  model: string,
  prompt: string,
  schema: object,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const body = await call(fetchImpl, key, `${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
    }),
  })
  const candidate = (body.candidates as { content?: { parts?: { text?: string }[] }; finishReason?: string }[] | undefined)?.[0]
  const text = candidate?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  if (!text) throw new GeminiError(`Gemini returned no text (${candidate?.finishReason ?? 'no candidates'})`, 502)
  try {
    return JSON.parse(text) as T
  } catch {
    throw new GeminiError('Gemini returned malformed JSON', 502)
  }
}
