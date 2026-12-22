import type { TagRequest, TagResponse } from './ai/settings'

/** Asks the AI for tags; throws an Error whose message can be shown. */
export async function requestTags(body: TagRequest, signal?: AbortSignal): Promise<TagResponse> {
  let response: Response
  try {
    response = await fetch('/-/books/ai/tag', {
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
    { ok: true; data: TagResponse } | { ok: false; error: string } | null
  if (!result) throw new Error('The AI took too long to answer. Try again.')
  if (!result.ok) throw new Error(result.error)
  return result.data
}
