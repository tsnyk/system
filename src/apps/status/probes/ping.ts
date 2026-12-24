import { execFile } from 'node:child_process'
import { isIP } from 'node:net'
import { domainToASCII } from 'node:url'

import type { Probe } from '../types'

import { hostOf, ProbeError, up } from './shared'

/**
 * Uses the `ping` program: Node cannot send ICMP itself. It needs no rights, as Docker lets every
 * user of a container open ICMP sockets (net.ipv4.ping_group_range).
 */
export const ping: Probe = async (config, { timeoutMs, signal }) => {
  const host = checkHost(hostOf(config))
  // -c 1 with -w: asks every second until one answer came or the time is over.
  const seconds = Math.max(1, Math.floor(timeoutMs / 1000))
  const args = ['-n', '-c', '1', '-w', String(seconds), host]
  const output = await run(args, signal)
  const time = /\btime[=<]([\d.]+) ?ms/.exec(output)?.[1]
  if (!time) throw new ProbeError(problemOf(output))
  return up(Number(time), 'Answers to ping')
}

/** The host becomes an argument of a program: it must never look like an option. */
export function checkHost(host: string): string {
  if (isIP(host)) return host
  // The conversion would quietly cut the host at some of these.
  const name = /[\s/\\?#@:]/.test(host) ? '' : domainToASCII(host)
  const label = '[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?'
  if (name.length > 253 || !new RegExp(`^${label}(?:\\.${label})*\\.?$`, 'i').test(name)) {
    throw new ProbeError('The host is not a valid name or address')
  }
  return name
}

function run(args: string[], signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'ping',
      args,
      {
        signal,
        killSignal: 'SIGKILL',
        maxBuffer: 64 * 1024,
        env: { PATH: process.env.PATH, LC_ALL: 'C' } as unknown as NodeJS.ProcessEnv,
      },
      (error, stdout, stderr) => {
        if (error?.code === 'ENOENT') reject(new ProbeError('The ping program is not installed'))
        else resolve(`${stdout}\n${stderr}`)
      },
    )
  })
}

function problemOf(output: string): string {
  if (/not known|No address associated|not supported/i.test(output)) {
    return 'The host name does not exist'
  }
  if (/failure in name resolution/i.test(output)) return 'The host name could not be looked up'
  if (/unreachable/i.test(output)) return 'The host cannot be reached'
  if (/not permitted|permission denied|missing cap_net_raw/i.test(output)) {
    return 'Ping is not allowed here (see net.ipv4.ping_group_range)'
  }
  return 'No answer to ping'
}
