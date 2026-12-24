import { request as requestPlain, STATUS_CODES, type IncomingMessage } from 'node:http'
import { request as requestSecure, type RequestOptions } from 'node:https'
import { TLSSocket } from 'node:tls'

import type { MonitorConfig } from '../monitor-types'
import type { CheckDetails, Probe } from '../types'

import { ATTEMPT_TIMEOUT_MS } from './connection'
import {
  certificateProblem,
  clean,
  decode,
  down,
  flag,
  integer,
  parseUrl,
  ProbeError,
  secret,
  stopwatch,
  text,
  up,
} from './shared'

const MAX_BODY = 1024 * 1024
const MAX_REDIRECTS = 10

interface Request {
  url: URL
  method: string
  headers: Record<string, string>
  body?: string
  ignoreTlsErrors: boolean
  signal: AbortSignal
}

/** One request. Whoever reads the answer must destroy it. */
export function send(options: Request): Promise<IncomingMessage> {
  const { url, method, headers, body, ignoreTlsErrors, signal } = options
  return new Promise((resolve, reject) => {
    const settings: RequestOptions & { autoSelectFamilyAttemptTimeout: number } = {
      method,
      headers,
      signal,
      agent: false,
      rejectUnauthorized: !ignoreTlsErrors,
      autoSelectFamilyAttemptTimeout: ATTEMPT_TIMEOUT_MS,
    }
    const request =
      url.protocol === 'https:' ? requestSecure(url, settings) : requestPlain(url, settings)
    request.on('response', resolve)
    request.on('upgrade', (response, socket) => {
      socket.on('error', () => {})
      // Destroying the answer has to close the connection here too.
      response.once('close', () => socket.destroy())
      resolve(response)
    })
    request.on('error', reject)
    request.on('close', () => reject(new ProbeError('The server closed the connection')))
    request.end(body || undefined)
  })
}

export function statusText(status = 0): string {
  return `HTTP ${status} ${STATUS_CODES[status] ?? ''}`.trim()
}

/** Splits the user name and password off an address: they must not travel on as part of it. */
export function readAddress(value: string, protocols: string[]) {
  const url = parseUrl(value)
  if (!url || !protocols.includes(url.protocol)) {
    throw new ProbeError(`The address must start with ${protocols[0]}// or ${protocols[1]}//`)
  }
  const { username, password } = url
  url.username = ''
  url.password = ''
  url.hash = ''
  return { url, username: decode(username), password: decode(password) }
}

export function basicAuth(username: string, password: string): Record<string, string> {
  if (!username && !password) return {}
  const value = Buffer.from(`${username}:${password}`).toString('base64')
  return { authorization: `Basic ${value}` }
}

export const http: Probe = async (config, { signal }) => {
  const accepted = readStatusRanges(text(config, 'acceptedStatus') || '200-299')
  const address = readAddress(text(config, 'url'), ['http:', 'https:'])
  let { url } = address
  let method = text(config, 'method') || 'GET'
  let body: string | undefined = secret(config, 'body')
  let headers: Record<string, string> = {
    ...basicAuth(
      text(config, 'username') || address.username,
      secret(config, 'password') || address.password,
    ),
    ...readHeaders(secret(config, 'headers')),
  }
  const ignoreTlsErrors = flag(config, 'ignoreTlsErrors')
  const elapsed = stopwatch()

  for (let redirects = 0; ; redirects++) {
    const response = await send({
      url,
      method,
      headers: {
        'user-agent': 'System-Status/1.0',
        accept: '*/*',
        'accept-encoding': 'identity',
        ...headers,
        ...(body && { 'content-length': String(Buffer.byteLength(body)) }),
      },
      body,
      ignoreTlsErrors,
      signal,
    })
    try {
      const status = response.statusCode ?? 0
      const { location } = response.headers
      if (
        flag(config, 'followRedirects') &&
        [301, 302, 303, 307, 308].includes(status) &&
        location
      ) {
        if (redirects === MAX_REDIRECTS) throw new ProbeError('Too many redirects')
        const next = URL.canParse(location, url) ? new URL(location, url) : undefined
        if (!next || !['http:', 'https:'].includes(next.protocol)) {
          throw new ProbeError('The server redirects to an address that is not valid')
        }
        // Headers and passwords were meant for the monitored server only.
        if (next.origin !== url.origin) headers = {}
        next.username = ''
        next.password = ''
        const becomesGet = status === 303 ? method !== 'HEAD' : status < 303 && method === 'POST'
        if (becomesGet) {
          method = 'GET'
          body = undefined
        }
        url = next
        continue
      }

      const details = certificateOf(response)
      const certProblem =
        details && !ignoreTlsErrors
          ? certificateProblem(details.certExpiresAt!, integer(config, 'certWarnDays'))
          : undefined
      const answer = statusText(status)
      if (!accepted.some(([from, to]) => status >= from && status <= to)) {
        return down(elapsed(), answer, details)
      }
      const problem = certProblem ?? (await contentProblem(config, response))
      if (problem) return down(elapsed(), `${answer}, but: ${problem}`, details)
      return up(elapsed(), answer, details)
    } finally {
      response.destroy()
    }
  }
}

function certificateOf({ socket }: IncomingMessage): CheckDetails | undefined {
  if (!(socket instanceof TLSSocket)) return
  const validTo = Date.parse(socket.getPeerCertificate().valid_to)
  return validTo ? { certExpiresAt: new Date(validTo).toISOString() } : undefined
}

/** `200-299, 401` */
export function readStatusRanges(value: string): [number, number][] {
  return value.split(',').map((part) => {
    const match = /^\s*(\d{3})(?:\s*-\s*(\d{3}))?\s*$/.exec(part)
    if (!match) throw new ProbeError('The accepted status codes are not valid')
    return [Number(match[1]), Number(match[2] ?? match[1])]
  })
}

export function readHeaders(value: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [index, line] of value.split('\n').entries()) {
    if (!line.trim()) continue
    const match = /^\s*([\w!#$%&'*+.^`|~-]+)\s*:\s*([\t\x20-\x7e\x80-\xff]*?)\s*$/.exec(line)
    if (!match) throw new ProbeError(`Line ${index + 1} of the headers is not valid`)
    headers[match[1].toLowerCase()] = match[2]
  }
  return headers
}

async function contentProblem(
  config: MonitorConfig,
  response: IncomingMessage,
): Promise<string | undefined> {
  const keyword = text(config, 'keyword')
  const jsonPath = text(config, 'jsonPath')
  if (!keyword && !jsonPath) return

  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response) {
    chunks.push(chunk)
    size += chunk.length
    if (size >= MAX_BODY) break
  }
  const body = Buffer.concat(chunks).toString('utf8')

  if (keyword) {
    const found = body.includes(keyword)
    if (found && flag(config, 'keywordAbsent')) return `the text "${clean(keyword, 60)}" is there`
    if (!found && !flag(config, 'keywordAbsent'))
      return `the text "${clean(keyword, 60)}" is missing`
  }
  if (!jsonPath) return
  if (size >= MAX_BODY) return 'the JSON is larger than 1 MB'
  let json: unknown
  try {
    json = JSON.parse(body)
  } catch {
    return 'the answer is not JSON'
  }
  const value = readJsonPath(json, jsonPath)
  if (value === undefined) return `${clean(jsonPath, 60)} is missing`
  const actual = typeof value === 'string' ? value : JSON.stringify(value)
  const expected = text(config, 'jsonExpected')
  if (expected && actual.trim() !== expected) {
    return `${clean(jsonPath, 60)} is "${clean(actual, 60)}"`
  }
}

/** `data.items[0].state`; undefined when there is no such value. */
export function readJsonPath(json: unknown, path: string): unknown {
  const keys = path.replace(/^\$\.?/, '').match(/[^.[\]]+/g) ?? []
  let value = json
  for (const part of keys) {
    const key = part.replace(/^(['"])(.*)\1$/, '$2')
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) return undefined
    value = (value as Record<string, unknown>)[key]
  }
  return value
}
