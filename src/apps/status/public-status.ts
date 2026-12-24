import { getPublicStatus } from './service'
import type { PublicStatus } from './types'

/** Server only. Null when it could not be read; why is only for the log. */
export async function publicStatusOrNull(): Promise<PublicStatus | null> {
  try {
    return await getPublicStatus()
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'error', msg: 'public_status_failed', err: String(error) }),
    )
    return null
  }
}
