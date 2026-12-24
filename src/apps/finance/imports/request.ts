import type { ImportPreview, ImportTarget } from '../types'

export interface ImportDone {
  importId: number
  added: number
  skipped: number
}
export type ImportAnswer<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }

/** Sends a statement; every problem comes back as a message that can be shown. */
async function send<T>(body: FormData, signal?: AbortSignal): Promise<ImportAnswer<T>> {
  let response: Response
  try {
    response = await fetch('/-/finance/import/upload', {
      method: 'POST',
      body,
      signal,
      // The proxy redirects an expired session to the sign-in page.
      redirect: 'manual',
    })
  } catch {
    return {
      ok: false,
      error: 'Could not reach the server. Check your connection and try again.',
    }
  }
  if (response.type === 'opaqueredirect')
    return { ok: false, error: 'Your session has ended. Reload the page.' }
  const answer = (await response.json().catch(() => null)) as ImportAnswer<T> | null
  if (answer) return answer
  return {
    ok: false,
    error:
      response.status === 413
        ? 'This file is too large.'
        : 'The server did not answer properly. Try again.',
  }
}

function form(file: File, password: string): FormData {
  const body = new FormData()
  body.set('file', file)
  if (password) body.set('password', password)
  return body
}

/** Reads a statement without saving anything. */
export const previewStatement = (file: File, password: string, signal?: AbortSignal) =>
  send<ImportPreview>(form(file, password), signal)

export function importStatement(
  file: File,
  password: string,
  target: ImportTarget,
  signal?: AbortSignal,
) {
  const body = form(file, password)
  body.set('target', JSON.stringify(target))
  return send<ImportDone>(body, signal)
}
