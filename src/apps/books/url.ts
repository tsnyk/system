/**
 * SSRF-safe URL validation. Only http(s), no credentials, no IP literals, no localhost /
 * internal names, non-default ports rejected, and host must be on the given allow-list
 * (exact host or subdomain of a listed suffix).
 */
export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string }

const BLOCKED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.lan',
  '.home',
  '.corp',
  '.intranet',
]

export function hostAllowed(host: string, allow: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  return allow.some((a) => h === a || h.endsWith(`.${a}`))
}

/** Pass `null` as allow-list to accept any public host (only for URLs the server never fetches). */
export function validateExternalUrl(raw: string, allowHosts: readonly string[] | null): UrlCheck {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048)
    return { ok: false, reason: 'invalid_url' }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, reason: 'invalid_url' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return { ok: false, reason: 'scheme_not_allowed' }
  if (url.username || url.password) return { ok: false, reason: 'credentials_not_allowed' }
  if (url.port && url.port !== '80' && url.port !== '443')
    return { ok: false, reason: 'port_not_allowed' }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (
    !host ||
    host === 'localhost' ||
    BLOCKED_SUFFIXES.some((s) => host.endsWith(s)) ||
    !host.includes('.')
  ) {
    return { ok: false, reason: 'host_not_allowed' }
  }
  // IPv4 literal (incl. decimal/hex shorthands that URL normalizes to dotted), IPv6 literal
  if (/^[\d.]+$/.test(host) || /^0x/i.test(host) || host.startsWith('[') || host.includes(':')) {
    return { ok: false, reason: 'ip_literal_not_allowed' }
  }
  if (allowHosts && !hostAllowed(host, allowHosts))
    return { ok: false, reason: 'host_not_allowlisted' }
  return { ok: true, url }
}

/** Returns the URL string if safe, else undefined (used during normalization). */
export function safeUrl(raw: unknown, allowHosts: readonly string[]): string | undefined {
  if (typeof raw !== 'string') return undefined
  const fixed = raw.startsWith('//') ? `https:${raw}` : raw
  const r = validateExternalUrl(fixed, allowHosts)
  if (!r.ok) return undefined
  r.url.protocol = 'https:' // a plain http cover would be blocked as mixed content
  return r.url.toString()
}
