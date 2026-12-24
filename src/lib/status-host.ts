import { getEnv } from './env'
import { STATUS_DATA_PATH, STATUS_MANIFEST_PATH, STATUS_PATH } from './paths'

/** "Status.Example.com:443" → "status.example.com". A dot at the end names the same host. */
const hostName = (host: string) => host.split(':', 1)[0].toLowerCase().replace(/\.$/, '')

/**
 * Whether a request came to the address of STATUS_URL. It looks at the Host header, which the
 * reverse proxy passes on; any other host, also a made-up one, is the main site.
 */
export function isStatusHost(headers: Headers): boolean {
  const { STATUS_URL } = getEnv()
  const host = headers.get('host')
  return Boolean(STATUS_URL && host) && hostName(host!) === new URL(STATUS_URL!).hostname
}

export type StatusHostAnswer =
  | { kind: 'serve' }
  | { kind: 'rewrite'; path: string }
  | { kind: 'redirect'; url: string }
  | { kind: 'refuse'; status: 404 | 405 }

const isUnder = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`)

/** `/api/…` and the API of an app. */
export const isApiPath = (pathname: string) => /^\/(-\/[^/]+\/)?api\//.test(pathname)

/** For programs, also on this host: the health probe, and the addresses that push monitors call. */
const OPEN_API = ['/api/health', '/api/push']

/** What the status page loads. */
const PAGE_FILES = [
  STATUS_DATA_PATH,
  STATUS_MANIFEST_PATH,
  '/branding',
  '/favicon.svg',
  '/robots.txt',
  '/_next',
]

/**
 * What the host of STATUS_URL answers: the status page and what it needs. Pages of the main site
 * lead there; everything else, such as APIs and server actions, does not exist here.
 */
export function answerOnStatusHost(
  method: string,
  pathname: string,
  search = '',
): StatusHostAnswer {
  if (OPEN_API.some((path) => isUnder(pathname, path))) return { kind: 'serve' }
  const reads = method === 'GET' || method === 'HEAD'
  if (pathname === '/') {
    // A server action is a POST to a page; the status page has none.
    return reads ? { kind: 'rewrite', path: STATUS_PATH } : { kind: 'refuse', status: 405 }
  }
  if (!reads) return { kind: 'refuse', status: 404 }
  if (PAGE_FILES.some((path) => isUnder(pathname, path))) return { kind: 'serve' }

  const { PUBLIC_SERVER_URL, STATUS_URL } = getEnv()
  if (pathname === STATUS_PATH) return { kind: 'redirect', url: `${STATUS_URL}/${search}` }
  if (isApiPath(pathname)) return { kind: 'refuse', status: 404 }
  return { kind: 'redirect', url: PUBLIC_SERVER_URL + pathname + search }
}
