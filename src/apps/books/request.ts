import type { TagRequest, TagResponse } from './ai/settings'
import type { PriceLookupResponse } from './price-lookup'

/** Calls one of our session endpoints; throws an Error whose message can be shown. */
async function request<T>(path: string, body: object, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
      // The proxy redirects an expired session to the sign-in page.
      redirect: 'manual',
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  if (response.type === 'opaqueredirect')
    throw new Error('Your session has ended. Reload the page.')
  const result = (await response.json().catch(() => null)) as
    { ok: true; data: T } | { ok: false; error: string } | null
  if (!result) throw new Error('The answer took too long. Try again.')
  if (!result.ok) throw new Error(result.error)
  return result.data
}

export const requestTags = (body: TagRequest, signal?: AbortSignal) =>
  request<TagResponse>('/-/books/ai/tag', body, signal)

export const requestNextPrice = (after: number, signal?: AbortSignal) =>
  request<PriceLookupResponse>('/-/books/prices', { after }, signal)
