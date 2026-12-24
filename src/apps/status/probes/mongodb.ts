import type { Probe } from '../types'

import { withConnection, type Connection } from './connection'
import { clean, down, NOT_UNDERSTOOD, ProbeError, up } from './shared'

const OP_MSG = 2013
const MAX_ANSWER = 256 * 1024
const COMMAND_NOT_FOUND = 59

export const mongodb: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    let answer = await run(connection, 'hello')
    // Servers before 4.4 only know the old name.
    if (answer.get('code') === COMMAND_NOT_FOUND) answer = await run(connection, 'isMaster')
    const latencyMs = connection.elapsed()
    if (answer.get('ok') !== 1) {
      const reason = answer.get('errmsg')
      return down(latencyMs, clean(typeof reason === 'string' ? reason : '') || NOT_UNDERSTOOD)
    }
    if (answer.get('isWritablePrimary') || answer.get('ismaster')) {
      return up(latencyMs, 'Takes reads and writes')
    }
    if (answer.get('secondary')) return up(latencyMs, 'Secondary of its replica set')
    if (answer.get('arbiterOnly')) return up(latencyMs, 'Arbiter of its replica set')
    return down(latencyMs, 'The server is not ready: neither primary nor secondary')
  })

type Values = Map<string, string | number | boolean | undefined>

async function run(connection: Connection, command: string): Promise<Values> {
  const document = Buffer.concat([
    Buffer.alloc(4),
    Buffer.from(`\x10${command}\0\x01\0\0\0`, 'latin1'),
    Buffer.from('\x02$db\0\x06\0\0\0admin\0\0', 'latin1'),
  ])
  document.writeInt32LE(document.length, 0)
  const head = Buffer.alloc(21)
  head.writeInt32LE(head.length + document.length, 0)
  head.writeInt32LE(1, 4)
  head.writeInt32LE(OP_MSG, 12)
  connection.write(Buffer.concat([head, document]))

  const answer = await connection.read(16)
  const length = answer.readInt32LE(0) - 16
  if (answer.readInt32LE(12) !== OP_MSG || length < 10 || length > MAX_ANSWER) {
    throw new ProbeError(NOT_UNDERSTOOD)
  }
  // 4 bytes of flags and the kind of the section come before the document.
  return readDocument((await connection.read(length)).subarray(5))
}

/** The simple values at the top of a BSON document; anything else is skipped. */
function readDocument(data: Buffer): Values {
  const values: Values = new Map()
  let offset = 4
  for (;;) {
    const type = data.readUInt8(offset++)
    if (type === 0) return values
    const end = data.indexOf(0, offset)
    if (end < 0) throw new ProbeError(NOT_UNDERSTOOD)
    const name = data.toString('utf8', offset, end)
    offset = end + 1
    let size: number
    switch (type) {
      case 0x01:
        values.set(name, data.readDoubleLE(offset))
        size = 8
        break
      case 0x02:
        size = 4 + data.readUInt32LE(offset)
        values.set(name, data.toString('utf8', offset + 4, offset + size - 1))
        break
      case 0x03:
      case 0x04:
        size = data.readUInt32LE(offset)
        if (size < 5) throw new ProbeError(NOT_UNDERSTOOD)
        break
      case 0x05:
        size = 5 + data.readUInt32LE(offset)
        break
      case 0x07:
        size = 12
        break
      case 0x08:
        values.set(name, data.readUInt8(offset) === 1)
        size = 1
        break
      case 0x0a:
        size = 0
        break
      case 0x10:
        values.set(name, data.readInt32LE(offset))
        size = 4
        break
      case 0x09: // date
      case 0x11: // timestamp
      case 0x12: // long
        size = 8
        break
      default:
        throw new ProbeError(NOT_UNDERSTOOD)
    }
    offset += size
  }
}
