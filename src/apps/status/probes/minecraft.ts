import { randomBytes } from 'node:crypto'
import { Resolver } from 'node:dns/promises'
import { isIP } from 'node:net'

import type { Probe } from '../types'

import { withConnection, type Connection } from './connection'
import {
  clean,
  hostOf,
  integer,
  NOT_UNDERSTOOD,
  optional,
  ProbeError,
  stopwatch,
  up,
} from './shared'
import { varInt, writeVarInt } from './varint'

const DEFAULT_PORT = 25565
/** Servers with many mods send long lists, but never this much. */
const MAX_PACKET = 512 * 1024

/** Minecraft Java Edition: what the game asks for its server list. */
export const minecraft: Probe = async (config, { timeoutMs, signal }) => {
  const target = await findServer(hostOf(config), integer(config, 'port'), timeoutMs, signal)
  return withConnection({ ...config, ...target }, signal, async (connection) => {
    const host = Buffer.from(target.host)
    const port = Buffer.alloc(2)
    port.writeUInt16BE(target.port)
    const handshake = [writeVarInt(-1), writeVarInt(host.length), host, port, writeVarInt(1)]
    connection.write(Buffer.concat([packet(0, ...handshake), packet(0)]))
    const status = readStatus(await readPacket(connection, 0))
    const latencyMs = connection.elapsed()

    // The ping is more exact. Some proxies never answer it, which does not make the server down.
    const wait = Math.min(1500, (timeoutMs - latencyMs) / 2)
    const pong = await optional(measure(connection), wait)
    const { playersOnline, playersMax } = status
    const players =
      playersOnline === undefined ? 'Online' : `${playersOnline}/${playersMax} players`
    return up(pong ?? latencyMs, players, status)
  })
}

/** Like the game: only the default port may be replaced by the SRV record. */
async function findServer(host: string, port: number, timeoutMs: number, signal: AbortSignal) {
  if (port !== DEFAULT_PORT || isIP(host)) return { host, port }
  const resolver = new Resolver({ timeout: Math.max(250, Math.floor(timeoutMs / 4)), tries: 1 })
  const abort = () => resolver.cancel()
  signal.addEventListener('abort', abort)
  try {
    const records = await resolver.resolveSrv(`_minecraft._tcp.${host}`)
    const [first] = records.sort((a, b) => a.priority - b.priority || b.weight - a.weight)
    return first?.name ? { host: first.name, port: first.port } : { host, port }
  } catch {
    return { host, port }
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

function packet(id: number, ...parts: Buffer[]): Buffer {
  const data = Buffer.concat([writeVarInt(id), ...parts])
  return Buffer.concat([writeVarInt(data.length), data])
}

/** The content of the next packet, without its id. */
async function readPacket(connection: Connection, id: number): Promise<Buffer> {
  let size = await connection.read(1)
  while (size.at(-1)! >= 0x80 && size.length < 5) {
    size = Buffer.concat([size, await connection.read(1)])
  }
  const length = varInt(size).value
  if (length < 1 || length > MAX_PACKET) throw new ProbeError(NOT_UNDERSTOOD)
  const data = await connection.read(length)
  const start = varInt(data)
  if (start.value !== id) throw new ProbeError(NOT_UNDERSTOOD)
  return data.subarray(start.end)
}

async function measure(connection: Connection): Promise<number> {
  const elapsed = stopwatch()
  const payload = randomBytes(8)
  connection.write(packet(1, payload))
  const answer = await readPacket(connection, 1)
  if (!answer.equals(payload)) throw new ProbeError(NOT_UNDERSTOOD)
  return elapsed()
}

function readStatus(data: Buffer) {
  const { value: length, end } = varInt(data)
  if (length < 2 || end + length > data.length) throw new ProbeError(NOT_UNDERSTOOD)
  const status = JSON.parse(data.toString('utf8', end, end + length))
  if (!status?.version && !status?.players && !status?.description) {
    throw new ProbeError(NOT_UNDERSTOOD)
  }
  const version = typeof status.version?.name === 'string' ? plainText(status.version.name) : ''
  const motd = plainText(status.description)
  const playersOnline = toCount(status.players?.online)
  const playersMax = toCount(status.players?.max)
  return {
    ...(version && { version: clean(version, 100) }),
    ...(playersOnline !== undefined && playersMax !== undefined && { playersOnline, playersMax }),
    ...(motd && { motd }),
  }
}

/** Servers may claim any number; only sensible ones are worth storing. */
export function toCount(value: unknown): number | undefined {
  const count = typeof value === 'string' && value ? Number(value) : value
  return Number.isInteger(count) && (count as number) >= 0 && (count as number) < 2 ** 31
    ? (count as number)
    : undefined
}

const MAX_TEXT = 500

/** The words of a chat component (text, list or object with `extra`), without colour codes. */
export function plainText(component: unknown): string {
  let found = ''
  const collect = (part: unknown, depth: number) => {
    // Deep or endless texts are only made to do harm.
    if (depth > 20 || found.length > MAX_TEXT * 4) return
    if (typeof part === 'string') found += part
    else if (Array.isArray(part)) for (const item of part) collect(item, depth + 1)
    else if (typeof part === 'object' && part !== null) {
      const { text, translate, extra } = part as Record<string, unknown>
      collect(text ?? translate, depth + 1)
      collect(extra, depth + 1)
    }
  }
  collect(component, 0)
  return found
    .slice(0, MAX_TEXT * 4)
    .replace(/§./gsu, '')
    .split('\n')
    .map((line) => clean(line, MAX_TEXT))
    .filter(Boolean)
    .slice(0, 5)
    .join('\n')
    .slice(0, MAX_TEXT)
}
