import { createHash, timingSafeEqual } from 'node:crypto'

import { getEnv } from '@/lib/env'

/**
 * Central API-key authentication, shared by every app's /-/<app>/api routes.
 *
 * One set of keys works for all apps: call `authenticateSystemRequest(request)`.
 *
 * - Secrets come only from the environment (SYSTEM_API_KEYS, SYSTEM_API_PREVIEW_KEYS,
 *   SYSTEM_API_WRITE_KEYS). Reading works with any of them; an app that lets API clients
 *   change data must require the `write` scope for it.
 *   Several comma-separated values may be active at once to allow zero-downtime rotation.
 * - Comparison hashes both sides to a fixed length and uses `timingSafeEqual`, and every
 *   configured secret is always compared (no early exit), so timing reveals neither the
 *   secret nor which slot matched.
 * - The provided token is never logged or echoed.
 */

export type ApiKeyScope = 'read' | 'preview' | 'write'

const BEARER = /^Bearer[ ]+([\x21-\x7e]{1,512})$/

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

export function extractBearerToken(authorization: string | null): string | null {
  if (!authorization) return null
  const match = BEARER.exec(authorization.trim())
  return match ? match[1] : null
}

export function matchesAnySecret(provided: string, secrets: readonly string[]): boolean {
  const providedDigest = digest(provided)
  let matched = 0
  for (const secret of secrets) {
    matched |= timingSafeEqual(providedDigest, digest(secret)) ? 1 : 0
  }
  return matched === 1
}

/**
 * Resolve the scope granted by an Authorization header, or null if invalid.
 * Preview and write secrets also grant read access.
 */
export function authenticateApiKey(
  authorization: string | null,
  secrets: { read: readonly string[]; preview: readonly string[]; write?: readonly string[] },
): ApiKeyScope | null {
  const token = extractBearerToken(authorization)
  if (!token) return null
  const isPreview = matchesAnySecret(token, secrets.preview)
  const isRead = matchesAnySecret(token, secrets.read)
  const isWrite = matchesAnySecret(token, secrets.write ?? [])
  if (isWrite) return 'write'
  if (isPreview) return 'preview'
  if (isRead) return 'read'
  return null
}

/** The configured central keys. */
export function getSystemApiKeys() {
  const env = getEnv()
  return { read: env.SYSTEM_API_KEYS, preview: env.SYSTEM_API_PREVIEW_KEYS, write: env.SYSTEM_API_WRITE_KEYS }
}

/** Scope granted to a request by the central API key, or null when it must be rejected. */
export function authenticateSystemRequest(request: Request): ApiKeyScope | null {
  return authenticateApiKey(request.headers.get('authorization'), getSystemApiKeys())
}
