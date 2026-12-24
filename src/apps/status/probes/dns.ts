import { lookup, Resolver } from 'node:dns/promises'
import { isIP, isIPv6, SocketAddress } from 'node:net'

import type { Probe } from '../types'

import { clean, down, hostOf, ProbeError, stopwatch, text, up } from './shared'

const PROBLEMS: Record<string, string> = {
  ENOTFOUND: 'The name does not exist',
  ESERVFAIL: 'The DNS server could not find out (SERVFAIL)',
  EREFUSED: 'The DNS server refused the question',
  ECONNREFUSED: 'The DNS server cannot be reached',
  ETIMEOUT: 'The DNS server did not answer',
  ECANCELLED: 'The DNS server did not answer',
  EBADNAME: 'The name is not valid',
  EBADRESP: 'The answer could not be understood',
  EFORMERR: 'The DNS server did not understand the question',
  ENOTIMP: 'The DNS server does not know this record type',
}

export const dns: Probe = async (config, { timeoutMs, signal }) => {
  const type = text(config, 'recordType') || 'A'
  const expected = text(config, 'expected')
  // Two tries, the second one waits twice as long.
  const resolver = new Resolver({ timeout: Math.max(250, Math.floor(timeoutMs / 3)), tries: 2 })
  const server = text(config, 'resolver')
  if (server) resolver.setServers([await serverAddress(server)])
  signal.throwIfAborted()
  const abort = () => resolver.cancel()
  signal.addEventListener('abort', abort)

  const elapsed = stopwatch()
  try {
    const values = await ask(resolver, hostOf(config), type)
    if (!values.length) return down(elapsed(), `There is no ${type} record`)
    const answer = clean(values.join(', '))
    if (expected && !values.some((value) => matches(type, value, expected))) {
      return down(elapsed(), `The answer is ${answer}`)
    }
    return up(elapsed(), answer)
  } catch (error) {
    const code = String((error as { code?: unknown }).code)
    if (code === 'ENODATA') return down(elapsed(), `There is no ${type} record`)
    throw PROBLEMS[code] ? new ProbeError(PROBLEMS[code]) : error
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

/** `1.1.1.1`, `1.1.1.1:53`, `[::1]:53` or a name, which the DNS of this machine looks up. */
async function serverAddress(server: string): Promise<string> {
  if (isIP(server)) return server
  const [, name, port] = /^\[?(.*?)\]?(?::(\d{1,5}))?$/.exec(server)!
  const { address } = isIP(name) ? { address: name } : await lookup(name)
  return `${isIPv6(address) ? `[${address}]` : address}:${port ?? 53}`
}

async function ask(resolver: Resolver, name: string, type: string): Promise<string[]> {
  switch (type) {
    case 'A':
      return resolver.resolve4(name)
    case 'AAAA':
      return resolver.resolve6(name)
    case 'CNAME':
      return resolver.resolveCname(name)
    case 'NS':
      return resolver.resolveNs(name)
    case 'PTR':
      return isIP(name) ? resolver.reverse(name) : resolver.resolvePtr(name)
    case 'TXT':
      return (await resolver.resolveTxt(name)).map((parts) => parts.join(''))
    case 'MX':
      return (await resolver.resolveMx(name)).map((mx) => `${mx.priority} ${mx.exchange}`)
    case 'SRV':
      return (await resolver.resolveSrv(name)).map(
        (srv) => `${srv.priority} ${srv.weight} ${srv.port} ${srv.name}`,
      )
    case 'CAA':
      return (await resolver.resolveCaa(name)).map(({ critical, ...rest }) => {
        const [tag, value] = Object.entries(rest).find(([key]) => key !== 'type') ?? []
        return `${critical} ${tag} ${value}`
      })
    case 'SOA': {
      const soa = await resolver.resolveSoa(name)
      return [`${soa.nsname} ${soa.hostmaster} ${soa.serial}`]
    }
    default:
      throw new ProbeError('This record type is not known')
  }
}

/** Addresses and names must be equal: 1.1.1.1 is not 11.1.1.1. Longer records contain the value. */
function matches(type: string, value: string, expected: string): boolean {
  const normal = (name: string) =>
    isIPv6(name)
      ? new SocketAddress({ address: name, family: 'ipv6' }).address
      : name.toLowerCase().replace(/\.$/, '')
  if (['A', 'AAAA', 'CNAME', 'NS', 'PTR'].includes(type)) return normal(value) === normal(expected)
  return value.toLowerCase().includes(expected.toLowerCase())
}
