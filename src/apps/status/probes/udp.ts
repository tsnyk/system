import { createSocket, type Socket } from 'node:dgram'
import { lookup } from 'node:dns/promises'

import type { MonitorConfig } from '../monitor-types'
import type { CheckResult } from '../types'

import { hostOf, integer, stopwatch } from './shared'

export interface UdpAnswer {
  answer: Buffer
  latencyMs: number
}
export type Ask = (packet: Buffer) => Promise<UdpAnswer>

/**
 * Opens a UDP socket that only hears the monitored server, and closes it whatever happens. Packets
 * get lost, so a question is repeated until there is an answer.
 */
export async function withUdp(
  config: MonitorConfig,
  { signal, timeoutMs }: { signal: AbortSignal; timeoutMs: number },
  talk: (ask: Ask) => Promise<CheckResult>,
): Promise<CheckResult> {
  const { address, family } = await lookup(hostOf(config))
  signal.throwIfAborted()
  const socket: Socket = createSocket(family === 6 ? 'udp6' : 'udp4')
  let fail: (error: Error) => void = () => {}
  const failed = new Promise<never>((_resolve, reject) => (fail = reject))
  failed.catch(() => {})
  const abort = () => fail(signal.reason)
  signal.addEventListener('abort', abort)
  socket.on('error', fail)

  const ask: Ask = async (packet) => {
    const elapsed = stopwatch()
    const answer = new Promise<Buffer>((resolve) => socket.once('message', resolve))
    socket.send(packet)
    const repeat = setInterval(() => socket.send(packet), Math.max(300, timeoutMs / 3))
    try {
      return { answer: await Promise.race([answer, failed]), latencyMs: elapsed() }
    } finally {
      clearInterval(repeat)
    }
  }

  try {
    const connected = new Promise<void>((resolve) => socket.once('connect', resolve))
    socket.connect(integer(config, 'port'), address)
    await Promise.race([connected, failed])
    return await talk(ask)
  } finally {
    signal.removeEventListener('abort', abort)
    socket.close()
  }
}
