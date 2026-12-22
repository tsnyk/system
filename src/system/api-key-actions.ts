'use server'

import { getSession } from '@/auth/session'
import { getSystemApiKeys, type ApiKeyScope } from '@/lib/api/keys'

export type RevealResult = { ok: true; key: string } | { ok: false; error: string }

/** One key in plain text. Sent only when asked for, so that keys are not part of any page. */
export async function revealApiKeyAction(scope: ApiKeyScope, index: number): Promise<RevealResult> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  const keys = getSystemApiKeys()
  // The arguments come from the browser and can be anything.
  const key = Object.hasOwn(keys, scope) && Number.isInteger(index) ? keys[scope][index] : undefined
  return key
    ? { ok: true, key }
    : { ok: false, error: 'This key no longer exists. Reload the page.' }
}
