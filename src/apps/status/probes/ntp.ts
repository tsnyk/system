import { randomBytes } from 'node:crypto'

import type { Probe } from '../types'

import { clean, down, NOT_UNDERSTOOD, ProbeError, up } from './shared'
import { withUdp } from './udp'

export const ntp: Probe = (config, context) =>
  withUdp(config, context, async (ask) => {
    const packet = Buffer.alloc(48)
    packet[0] = 0x23 // version 4, client
    // The server sends our time back. A random one tells nothing and proves the answer is for us.
    const cookie = randomBytes(8)
    cookie.copy(packet, 40)
    const { answer, latencyMs } = await ask(packet)

    if (answer.length < 48 || (answer[0] & 7) !== 4 || !answer.subarray(24, 32).equals(cookie)) {
      throw new ProbeError(NOT_UNDERSTOOD)
    }
    const stratum = answer[1]
    if (stratum === 0) {
      return down(latencyMs, `The server refused (${clean(answer.toString('latin1', 12, 16))})`)
    }
    if (answer[0] >> 6 === 3 || stratum > 15) {
      return down(latencyMs, 'The clock of the server is not synchronised')
    }
    return up(latencyMs, `Stratum ${stratum}`)
  })
