import type { Probe } from '../types'

import { withConnection, type Connection } from './connection'
import { clean, down, NOT_UNDERSTOOD, optional, ProbeError, up } from './shared'

const MAX_PACKET = 64 * 1024

export const mysql: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    const greeting = await readPacket(connection)
    const latencyMs = connection.elapsed()
    if (greeting[0] === 0xff) {
      return down(latencyMs, clean(greeting.toString('utf8', 3)) || NOT_UNDERSTOOD)
    }
    const end = greeting.indexOf(0, 1)
    if (greeting[0] !== 10 || end < 2) throw new ProbeError(NOT_UNDERSTOOD)
    const version = clean(greeting.toString('utf8', 1, end), 100)
    await optional(finish(connection), 1000)
    return up(latencyMs, 'The server answers', { version })
  })

async function readPacket(connection: Connection): Promise<Buffer> {
  const head = await connection.read(4)
  const length = head.readUIntLE(0, 3)
  if (length < 1 || length > MAX_PACKET) throw new ProbeError(NOT_UNDERSTOOD)
  return connection.read(length)
}

/**
 * MySQL blocks a host after 100 connections that end in the middle of the handshake. So a user that
 * does not exist tries to sign in; being refused is not counted.
 */
async function finish(connection: Connection) {
  const fixed = Buffer.alloc(32)
  fixed.writeUInt32LE(0x00088201, 0) // long password, protocol 4.1, secure connection, plugins
  fixed.writeUInt32LE(MAX_PACKET, 4)
  fixed[8] = 33 // utf8
  const names = Buffer.from('system-status\0\0mysql_native_password\0')
  connection.write(packet(1, Buffer.concat([fixed, names])))
  const [kind] = await readPacket(connection)
  if (kind === 0xff) return
  // The server prefers another way to sign in: an empty password for that one too.
  connection.write(packet(3, Buffer.alloc(0)))
  await readPacket(connection)
}

function packet(sequence: number, data: Buffer): Buffer {
  const head = Buffer.alloc(4)
  head.writeUIntLE(data.length, 0, 3)
  head[3] = sequence
  return Buffer.concat([head, data])
}
