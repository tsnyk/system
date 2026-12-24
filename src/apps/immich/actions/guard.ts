import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { getSession } from '@/auth/session'
import { IMMICH_FULL_PATH } from '@/lib/paths'

import { isUuid, type ImmichResult } from '../client'
import { IMMICH_PATH } from '../href'

/** Server only. What every server action of these pages goes through. */

/** Has the pages read again, in the dashboard and at /immich: the browser may hold some of both. */
export function refreshPages() {
  revalidatePath(IMMICH_PATH, 'layout')
  revalidatePath(IMMICH_FULL_PATH, 'layout')
}

export type Answer<T = void> = { ok: true; data: T } | { ok: false; error: string }

export const uuid = z.string().refine(isUuid, 'Not an Immich id')
export const uuids = z.array(uuid).min(1).max(5000)

/**
 * Checks the session and the arguments (they come from the browser, whatever their declared type),
 * makes the Immich call and has the pages read again. `refresh: false` is for actions that only read.
 */
export async function guarded<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  call: (value: z.output<S>) => Promise<ImmichResult<T>>,
  { refresh = true }: { refresh?: boolean } = {},
): Promise<Answer<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const { message } = parsed.error.issues[0]
    // Own messages are sentences; zod's own ones are not meant for people.
    return { ok: false, error: message.endsWith('.') ? message : 'This input is not valid.' }
  }
  const result = await call(parsed.data)
  if (!result.ok) return { ok: false, error: result.error.message }
  if (refresh) refreshPages()
  return { ok: true, data: result.data }
}
