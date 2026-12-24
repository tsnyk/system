import type { MonitorConfig } from '../monitor-types'
import type { CheckDetails, CheckResult } from '../types'

/** What every probe uses: reading settings, and wording of results and errors. */

/** Something the server or the settings got wrong. Its message is shown to the owner as it is. */
export class ProbeError extends Error {}

export const NOT_UNDERSTOOD = 'The answer could not be understood'

export const up = (
  latencyMs: number | null,
  message: string,
  details?: CheckDetails,
): CheckResult => ({ ok: true, latencyMs, message, details })

/** The server answered in time, but not well. */
export const down = (
  latencyMs: number | null,
  message: string,
  details?: CheckDetails,
): CheckResult => ({ ok: false, latencyMs, message, details })

export const text = (config: MonitorConfig, name: string) => String(config[name] ?? '').trim()
export const integer = (config: MonitorConfig, name: string) => Number(config[name] ?? 0)
export const flag = (config: MonitorConfig, name: string) => config[name] === true

/** Passwords may start or end with a space. */
export const secret = (config: MonitorConfig, name: string) => String(config[name] ?? '')

/** Without the brackets of `[::1]`, which only addresses with a port need. */
export const hostOf = (config: MonitorConfig) => text(config, 'host').replace(/^\[(.*)\]$/, '$1')

/** Text of a server, safe to store and show: one line, no control characters, not long. */
export function clean(value: string, max = 200): string {
  const line = value
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .replaceAll('�', '')
    .trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

export function parseUrl(value: string): URL | undefined {
  return URL.canParse(value) ? new URL(value) : undefined
}

/** Undoes %-codes, as in the password of an address. */
export function decode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function stopwatch() {
  const start = performance.now()
  return () => Math.round((performance.now() - start) * 10) / 10
}

/** For steps that are nice to have: undefined when they fail or take too long. */
export async function optional<T>(step: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(resolve, ms, undefined)
  })
  try {
    return await Promise.race([step.catch(() => undefined), late])
  } finally {
    clearTimeout(timer)
  }
}

const DAY = 86_400_000

/** What is wrong with the end of a certificate; undefined when it lasts long enough. */
export function certificateProblem(expiresAt: string, warnDays: number): string | undefined {
  const days = Math.floor((Date.parse(expiresAt) - Date.now()) / DAY)
  if (days < 0) return 'The certificate has expired'
  if (warnDays > 0 && days < warnDays) return `Certificate ${endsIn(expiresAt)}`
}

export function endsIn(expiresAt: string): string {
  const days = Math.floor((Date.parse(expiresAt) - Date.now()) / DAY)
  return days === 0 ? 'ends today' : `ends in ${days} ${days === 1 ? 'day' : 'days'}`
}

const MESSAGES: Record<string, string> = {
  ECONNREFUSED: 'Connection refused',
  ECONNRESET: 'The server closed the connection',
  EPIPE: 'The server closed the connection',
  ECONNABORTED: 'The server closed the connection',
  ETIMEDOUT: 'No answer to the connection',
  EHOSTUNREACH: 'The host cannot be reached',
  ENETUNREACH: 'The network of the host cannot be reached',
  EHOSTDOWN: 'The host cannot be reached',
  EACCES: 'This machine does not allow the connection',
  ENOTFOUND: 'The host name does not exist',
  EAI_AGAIN: 'The host name could not be looked up',
  CERT_HAS_EXPIRED: 'The certificate has expired',
  CERT_NOT_YET_VALID: 'The certificate is not valid yet',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'The certificate is self-signed',
  SELF_SIGNED_CERT_IN_CHAIN: 'The certificate is from an unknown issuer',
  UNABLE_TO_GET_ISSUER_CERT: 'The certificate is from an unknown issuer',
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'The certificate is from an unknown issuer',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'The certificate is from an unknown issuer',
  CERT_REVOKED: 'The certificate was revoked',
  ERR_TLS_CERT_ALTNAME_INVALID: 'The certificate is for another host name',
  EPROTO: 'The TLS handshake failed',
  // Buffer methods that read past the end: the answer is shorter than it says.
  ERR_OUT_OF_RANGE: NOT_UNDERSTOOD,
  ERR_BUFFER_OUT_OF_BOUNDS: NOT_UNDERSTOOD,
}

/** Our own words only: error messages of libraries may repeat addresses with passwords in them. */
export function explain(error: unknown): string {
  if (error instanceof ProbeError) return error.message
  if (error instanceof AggregateError && error.errors.length) return explain(error.errors[0])
  const code = String((error as { code?: unknown } | null)?.code ?? '')
  if (MESSAGES[code]) return MESSAGES[code]
  if (code.startsWith('ERR_SSL_')) return 'The TLS handshake failed'
  if (code.startsWith('HPE_')) return 'The answer is not valid HTTP'
  if (code.startsWith('ERR_HTTP2_')) return 'The answer is not valid HTTP/2'
  if (error instanceof SyntaxError) return NOT_UNDERSTOOD
  return code ? `The check failed (${clean(code, 60)})` : 'The check failed'
}
