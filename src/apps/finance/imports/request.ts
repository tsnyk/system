import type { ImportPreview, ImportTarget } from '../types'

export interface ImportDone {
  /** null: every row was saved already, so there is no import to undo */
  importId: number | null
  /** where the rows are; for a new account, the one that was created */
  accountId: number
  added: number
  skipped: number
}
/** `code`: "password" when the file needs one or it was wrong, "session" when the user must sign in. */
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
    return { ok: false, error: 'Your session has ended. Reload the page.', code: 'session' }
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

/** Reads a statement without saving anything. With `accountId` it is compared with that account. */
export function previewStatement(
  file: File,
  password: string,
  signal?: AbortSignal,
  accountId?: number,
) {
  const body = form(file, password)
  if (accountId !== undefined) body.set('accountId', String(accountId))
  return send<ImportPreview>(body, signal)
}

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
