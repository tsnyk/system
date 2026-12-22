import type { ErrorCategory } from '../types'
import { validateExternalUrl } from '../url'

import type { ProviderContext } from './types'

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export const USER_AGENT = 'BookMetadataDiscovery/0.1 (book metadata lookup; respects robots.txt)'

export class ProviderError extends Error {
  constructor(
    public category: ErrorCategory,
    message: string,
    public httpStatus?: number,
    public retryAfterSec?: number,
  ) {
    super(message)
    this.name = 'ProviderError'
  }
}

export interface HttpResponse {
  status: number
  url: string
  text: string
  /** raw Set-Cookie values */
  cookies: string[]
}

export interface FetchOptions {
  allowHosts: readonly string[]
  headers?: Record<string, string>
  maxRedirects?: number
  /** statuses returned to the caller instead of thrown (e.g. 404 = not found) */
  passStatuses?: number[]
  maxBytes?: number
  /** sends a form POST instead of a GET; redirects are then refused */
  form?: Record<string, string>
  /** also refuses plain http */
  httpsOnly?: boolean
}

export function parseRetryAfter(value: string | null, nowMs = Date.now()): number | undefined {
  if (!value) return undefined
  if (/^\d+$/.test(value.trim())) return Number(value.trim())
  const time = Date.parse(value)
  return Number.isFinite(time) ? Math.max(0, Math.ceil((time - nowMs) / 1000)) : undefined
}

type FetchContext = Pick<ProviderContext, 'fetch' | 'timeoutMs' | 'pace'>

/**
 * Request with the provider's request pacing, a timeout per hop (body included), a size limit,
 * manual redirects (each hop must be allow-listed) and failures classified as ErrorCategory.
 */
export async function safeFetch(
  ctx: FetchContext,
  rawUrl: string,
  opts: FetchOptions,
): Promise<HttpResponse> {
  const { data, ...response } = await safeFetchBytes(ctx, rawUrl, opts)
  return { ...response, text: new TextDecoder().decode(data) }
}

/** The same for files that are not text. */
export async function safeFetchBytes(
  ctx: FetchContext,
  rawUrl: string,
  opts: FetchOptions,
): Promise<Omit<HttpResponse, 'text'> & { data: Buffer }> {
  await ctx.pace?.()
  let current = rawUrl
  const maxRedirects = opts.form ? 0 : (opts.maxRedirects ?? 3)
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = validateExternalUrl(current, opts.allowHosts)
    if (!check.ok) throw new ProviderError('access_denied', `URL rejected (${check.reason})`)
    if (opts.httpsOnly && check.url.protocol !== 'https:')
      throw new ProviderError('access_denied', 'URL rejected (https_required)')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), ctx.timeoutMs)
    try {
      const res = await ctx.fetch(check.url.toString(), {
        method: opts.form ? 'POST' : 'GET',
        body: opts.form && new URLSearchParams(opts.form),
        redirect: 'manual',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'th,en;q=0.8', ...opts.headers },
      })
      const location = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel()
        current = new URL(location, check.url).toString()
        continue
      }
      if (opts.passStatuses?.includes(res.status) || res.ok) {
        const data = await readLimited(res, opts.maxBytes ?? 3_000_000)
        return { status: res.status, url: check.url.toString(), data, cookies: res.headers.getSetCookie() }
      }
      await res.body?.cancel()
      throw statusError(res)
    } catch (error) {
      if (error instanceof ProviderError) throw error
      if (controller.signal.aborted) throw new ProviderError('timeout', 'Provider timed out')
      throw new ProviderError('provider_unavailable', 'Network error contacting provider')
    } finally {
      clearTimeout(timer)
    }
  }
  throw new ProviderError('unexpected_response', 'Too many redirects')
}

function statusError({ status, headers }: Response): ProviderError {
  if (status === 429) {
    const retryAfter = parseRetryAfter(headers.get('retry-after'))
    return new ProviderError('rate_limited', 'Provider rate limit', status, retryAfter)
  }
  if (status === 401 || status === 403) {
    return new ProviderError('access_denied', 'Provider denied access', status)
  }
  if (status >= 500) return new ProviderError('provider_unavailable', 'Provider error', status)
  return new ProviderError('unexpected_response', 'Unexpected provider response', status)
}

/** Stops reading as soon as the limit is passed, instead of buffering an endless body. */
async function readLimited(res: Response, maxBytes: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0)
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks)
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw new ProviderError('unexpected_response', 'Response too large')
    }
    chunks.push(value)
  }
}

export function parseJson<T = unknown>(text: string): T {
  try {
    return JSON.parse(text) as T
  } catch {
    throw new ProviderError('parse_error', 'Invalid JSON from provider')
  }
}
