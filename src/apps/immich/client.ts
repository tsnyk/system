import { getEnv } from '@/lib/env'

/**
 * Server only. Talks to the Immich server on this machine with the API key from IMMICH_API_KEY.
 * The key never leaves the server: the browser only sees our own /-/immich addresses.
 */

export type ImmichErrorKind =
  | 'not-configured'
  | 'unreachable'
  | 'timeout'
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'bad-request'
  | 'too-large'
  | 'server'
  | 'bad-answer'

export interface ImmichError {
  kind: ImmichErrorKind
  /** Immich's HTTP status, when it answered. */
  status?: number
  message: string
}

export type ImmichResult<T> = { ok: true; data: T } | { ok: false; error: ImmichError }

export type QueryValue = string | number | boolean | null | undefined | readonly (string | number)[]
export type Query = Record<string, QueryValue>

const TIMEOUT_MS = 15_000
const MAX_JSON_BYTES = 32 * 1024 * 1024

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Immich ids are UUIDs. Checked before an id goes into a path. */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}

export interface ImmichConfig {
  url: string
  apiKey: string
}

/** Null until IMMICH_API_KEY is set. */
export function immichConfig(): ImmichConfig | null {
  const env = getEnv()
  return env.IMMICH_API_KEY ? { url: env.IMMICH_URL, apiKey: env.IMMICH_API_KEY } : null
}

/**
 * The address of an Immich API path: `/assets/x` on `http://host:2283` becomes
 * `http://host:2283/api/assets/x`. Empty query values are left out, arrays repeat the name.
 */
export function buildImmichUrl(base: string, path: string, query: Query = {}): string {
  if (!path.startsWith('/') || path.includes('..') || path.includes('//')) {
    throw new Error(`Invalid Immich path: ${path}`)
  }
  const root = base.replace(/\/+$/, '').replace(/\/api$/, '')
  const url = new URL(`${root}/api${path}`)
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      for (const item of value) url.searchParams.append(name, String(item))
    } else {
      url.searchParams.set(name, String(value))
    }
  }
  return url.toString()
}

const MESSAGES: Record<ImmichErrorKind, string> = {
  'not-configured': 'Immich is not set up yet. Add IMMICH_API_KEY to the environment.',
  unreachable:
    'Immich could not be reached. Check that the Immich server is running and IMMICH_URL is right.',
  timeout: 'Immich took too long to answer. Try again.',
  unauthorized:
    'Immich did not accept the API key. Make a new key in Immich and update IMMICH_API_KEY.',
  forbidden: 'The API key may not do this. Give the key more permissions in Immich.',
  'not-found': 'Immich could not find this.',
  'bad-request': 'Immich did not accept the request.',
  'too-large': 'The file is too large for Immich.',
  server: 'Immich reported a problem. Check the Immich server logs.',
  'bad-answer': 'Immich gave an answer that could not be read.',
}

export function immichError(kind: ImmichErrorKind, status?: number, detail?: string): ImmichError {
  return {
    kind,
    ...(status ? { status } : {}),
    message: detail ? `${MESSAGES[kind]} ${detail}` : MESSAGES[kind],
  }
}

/** What an Immich HTTP error means for us. `body` is Immich's JSON error, if any. */
export function errorForStatus(status: number, body?: unknown): ImmichError {
  const detail = immichMessage(body)
  if (status === 401) return immichError('unauthorized', status)
  if (status === 403) return immichError('forbidden', status, detail)
  if (status === 404) return immichError('not-found', status)
  if (status === 413) return immichError('too-large', status)
  if (status === 400 || status === 409 || status === 422) {
    return immichError('bad-request', status, detail)
  }
  return immichError('server', status)
}

/** Immich errors look like { message: string | string[], error, statusCode }. */
function immichMessage(body: unknown): string | undefined {
  if (!body || typeof body !== 'object' || !('message' in body)) return undefined
  const { message } = body as { message: unknown }
  const text = Array.isArray(message)
    ? message.filter((m) => typeof m === 'string').join('; ')
    : message
  if (typeof text !== 'string' || !text.trim()) return undefined
  const clean = text.trim().slice(0, 300)
  return /[.!?]$/.test(clean) ? clean : `${clean}.`
}

/** A failed fetch: no answer at all, or a timeout. */
export function errorForException(error: unknown): ImmichError {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return immichError('timeout')
  }
  return immichError('unreachable')
}

export interface ImmichRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Query
  /** Sent as JSON, unless it is FormData. */
  body?: unknown
  timeoutMs?: number
}

/** Calls the Immich API and reads its JSON answer. Never throws. */
export async function immich<T>(
  path: string,
  request: ImmichRequest = {},
): Promise<ImmichResult<T>> {
  const config = immichConfig()
  if (!config) return { ok: false, error: immichError('not-configured') }
  let response: Response
  try {
    const isForm = request.body instanceof FormData
    response = await fetch(buildImmichUrl(config.url, path, request.query), {
      method: request.method ?? 'GET',
      headers: {
        'x-api-key': config.apiKey,
        Accept: 'application/json',
        ...(request.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body:
        request.body === undefined
          ? undefined
          : isForm
            ? (request.body as FormData)
            : JSON.stringify(request.body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(request.timeoutMs ?? TIMEOUT_MS),
    })
  } catch (error) {
    return { ok: false, error: errorForException(error) }
  }
  try {
    const text = await readText(response)
    const json = text ? (JSON.parse(text) as unknown) : undefined
    if (!response.ok) return { ok: false, error: errorForStatus(response.status, json) }
    return { ok: true, data: json as T }
  } catch (error) {
    if (!response.ok) return { ok: false, error: errorForStatus(response.status) }
    if (error instanceof Error && error.name === 'TimeoutError') {
      return { ok: false, error: immichError('timeout') }
    }
    return { ok: false, error: immichError('bad-answer') }
  }
}

/** Headers of the browser's request that a media proxy passes on to Immich. */
const PASSED_REQUEST_HEADERS = ['range', 'if-range', 'if-none-match', 'if-modified-since']
/** Headers of Immich's answer that a media proxy passes back. */
const PASSED_RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
  'content-disposition',
]

/**
 * Streams an Immich file (thumbnail, original, video) back to the browser, passing Range through
 * so videos can seek. Never throws.
 */
export async function immichStream(
  path: string,
  incoming: Request,
  { query, download }: { query?: Query; download?: boolean } = {},
): Promise<Response> {
  const config = immichConfig()
  if (!config) return emptyError(immichError('not-configured'), 503)
  const headers = new Headers({ 'x-api-key': config.apiKey })
  for (const name of PASSED_REQUEST_HEADERS) {
    const value = incoming.headers.get(name)
    if (value) headers.set(name, value)
  }
  let upstream: Response
  try {
    upstream = await fetch(buildImmichUrl(config.url, path, query), {
      headers,
      cache: 'no-store',
      redirect: 'error',
      signal: incoming.signal,
    })
  } catch (error) {
    return emptyError(errorForException(error), 502)
  }
  if (!upstream.ok && upstream.status !== 304 && upstream.status !== 206) {
    await upstream.body?.cancel()
    const error = errorForStatus(upstream.status)
    return emptyError(error, upstream.status === 404 ? 404 : 502)
  }
  const out = new Headers()
  for (const name of PASSED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name)
    if (value) out.set(name, value)
  }
  if (download && !out.get('content-disposition')?.startsWith('attachment')) {
    out.set('content-disposition', 'attachment')
  }
  // Only for this browser: the files are private.
  out.set('Cache-Control', download ? 'private, no-store' : 'private, max-age=86400')
  out.set('X-Content-Type-Options', 'nosniff')
  return new Response(upstream.body, { status: upstream.status, headers: out })
}

function emptyError(error: ImmichError, status: number): Response {
  return new Response(null, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Immich-Error': error.kind },
  })
}

async function readText(response: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = response.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_JSON_BYTES) {
      await reader.cancel()
      throw new Error('Answer too large')
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** A small file (a preview) as bytes, for work on the server. Never throws. */
export async function immichStreamBytes(
  path: string,
  query?: Query,
): Promise<ImmichResult<Buffer>> {
  const config = immichConfig()
  if (!config) return { ok: false, error: immichError('not-configured') }
  try {
    const response = await fetch(buildImmichUrl(config.url, path, query), {
      headers: { 'x-api-key': config.apiKey },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) return { ok: false, error: errorForStatus(response.status) }
    return { ok: true, data: Buffer.from(await response.arrayBuffer()) }
  } catch (error) {
    return { ok: false, error: errorForException(error) }
  }
}
