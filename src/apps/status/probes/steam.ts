import type { Probe } from '../types'

import { clean, NOT_UNDERSTOOD, ProbeError, up } from './shared'
import { withUdp } from './udp'

const QUESTION = Buffer.from('\xff\xff\xff\xffTSource Engine Query\0', 'latin1')
const INFO = 0x49
const CHALLENGE = 0x41

/** A2S_INFO, which most games with a Steam server list answer. */
export const steam: Probe = (config, context) =>
  withUdp(config, context, async (ask) => {
    let { answer, latencyMs } = await ask(QUESTION)
    // The server first sends a number that we must repeat. It may change it, but not forever.
    for (let tries = 0; tries < 4 && kindOf(answer) === CHALLENGE && answer.length >= 9; tries++) {
      const again = await ask(Buffer.concat([QUESTION, answer.subarray(5, 9)]))
      answer = again.answer
      latencyMs = again.latencyMs
    }
    if (kindOf(answer) !== INFO) throw new ProbeError(NOT_UNDERSTOOD)

    let offset = 6
    const string = () => {
      const end = answer.indexOf(0, offset)
      if (end < 0) throw new ProbeError(NOT_UNDERSTOOD)
      const value = answer.toString('utf8', offset, end)
      offset = end + 1
      return value
    }
    const name = string()
    const map = string()
    string() // folder
    string() // game
    const playersOnline = answer.readUInt8(offset + 2)
    const playersMax = answer.readUInt8(offset + 3)
    // app id, players, places, bots, kind, system, password, anti-cheat
    offset += 9
    const version = clean(string(), 100)
    const players = `${playersOnline}/${playersMax} players`
    return up(latencyMs, map ? `${players} on ${clean(map, 60)}` : players, {
      playersOnline,
      playersMax,
      motd: clean(name),
      ...(version && { version }),
    })
  })

const kindOf = (answer: Buffer) =>
  answer.length > 5 && answer.readInt32LE(0) === -1 ? answer[4] : undefined
