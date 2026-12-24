import type { Probe } from '../types'

import { withConnection } from './connection'
import { clean, NOT_UNDERSTOOD, ProbeError, up } from './shared'

const MAX_FRAME = 128 * 1024

/** AMQP 0-9-1, as RabbitMQ speaks it. */
export const amqp: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    connection.write(Buffer.from('AMQP\0\0\x09\x01', 'latin1'))
    const head = await connection.read(7)
    // A server that wants another version sends its own header instead.
    if (head.toString('latin1', 0, 4) === 'AMQP') {
      throw new ProbeError('The server does not speak AMQP 0-9-1')
    }
    const length = head.readUInt32BE(3)
    if (head[0] !== 1 || length < 10 || length > MAX_FRAME) throw new ProbeError(NOT_UNDERSTOOD)
    const frame = await connection.read(length)
    const isStart = frame.readUInt16BE(0) === 10 && frame.readUInt16BE(2) === 10
    if (!isStart) throw new ProbeError(NOT_UNDERSTOOD)

    const table = frame.subarray(10, 10 + frame.readUInt32BE(6))
    const version = [readText(table, 'product'), readText(table, 'version')].join(' ').trim()
    return up(connection.elapsed(), 'AMQP answers', version ? { version } : undefined)
  })

/** A text value of the server's properties, stored as name, "S", length, text. */
function readText(table: Buffer, name: string): string {
  const mark = Buffer.concat([Buffer.from([name.length]), Buffer.from(`${name}S`)])
  const start = table.indexOf(mark)
  if (start < 0) return ''
  const offset = start + mark.length
  return clean(table.toString('utf8', offset + 4, offset + 4 + table.readUInt32BE(offset)), 60)
}
