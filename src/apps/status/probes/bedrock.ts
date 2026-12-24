import { randomBytes } from 'node:crypto'

import type { Probe } from '../types'

import { plainText, toCount } from './minecraft'
import { clean, NOT_UNDERSTOOD, ProbeError, up } from './shared'
import { withUdp } from './udp'

const MAGIC = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex')

/** Minecraft Bedrock Edition: the "unconnected ping" of its network library RakNet. */
export const bedrock: Probe = (config, context) =>
  withUdp(config, context, async (ask) => {
    const time = randomBytes(8)
    const packet = Buffer.concat([Buffer.from([0x01]), time, MAGIC, randomBytes(8)])
    const { answer, latencyMs } = await ask(packet)

    // 0x1c, our time, id of the server, magic, length of the text, text
    const isPong =
      answer[0] === 0x1c &&
      answer.subarray(1, 9).equals(time) &&
      answer.subarray(17, 33).equals(MAGIC)
    if (!isPong) throw new ProbeError(NOT_UNDERSTOOD)
    const length = answer.readUInt16BE(33)
    if (35 + length > answer.length) throw new ProbeError(NOT_UNDERSTOOD)
    const parts = answer.toString('utf8', 35, 35 + length).split(/(?<!\\);/)
    const [edition, name, , version, online, max, , world] = parts
    if (edition !== 'MCPE' && edition !== 'MCEE') throw new ProbeError(NOT_UNDERSTOOD)

    const motd = plainText([name, world].filter(Boolean).join('\n').replaceAll('\\;', ';'))
    const playersOnline = toCount(online)
    const playersMax = toCount(max)
    const hasPlayers = playersOnline !== undefined && playersMax !== undefined
    return up(latencyMs, hasPlayers ? `${playersOnline}/${playersMax} players` : 'Online', {
      ...(version && { version: clean(version, 100) }),
      ...(hasPlayers && { playersOnline, playersMax }),
      ...(motd && { motd }),
    })
  })
