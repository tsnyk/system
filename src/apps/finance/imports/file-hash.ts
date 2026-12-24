import { createHash, createHmac } from 'node:crypto'

import { getEnv } from '@/lib/env'

/**
 * Recognizes a file that was imported before. Keyed with PAYLOAD_SECRET, so that a database dump
 * does not tell anyone whether a statement they hold was imported here. With another secret the
 * files look new again; the rows are still recognized.
 */
export function fileHash(bytes: Uint8Array): string {
  const key = createHash('sha256').update(`${getEnv().PAYLOAD_SECRET}:finance-file`).digest()
  return createHmac('sha256', key).update(bytes).digest('base64url')
}
