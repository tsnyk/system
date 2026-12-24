import type { Probe } from '../types'

import { withConnection } from './connection'
import { NOT_UNDERSTOOD, ProbeError, up } from './shared'

/** PRELOGIN with the options VERSION and ENCRYPTION ("not supported"), and the end mark. */
const PRELOGIN = Buffer.from(
  '1201001a00000000' + '00000b0006' + '0100110001' + 'ff' + '000000000000' + '02',
  'hex',
)

export const mssql: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    connection.write(PRELOGIN)
    const head = await connection.read(8)
    const length = head.readUInt16BE(2) - 8
    if (head[0] !== 0x04 || length < 11) throw new ProbeError(NOT_UNDERSTOOD)
    const body = await connection.read(length)
    if (body[0] !== 0) throw new ProbeError(NOT_UNDERSTOOD)
    const start = body.readUInt16BE(1)
    const build = body.readUInt16BE(start + 2)
    const version = `${body.readUInt8(start)}.${body.readUInt8(start + 1)}.${build}`
    return up(connection.elapsed(), 'The server answers', { version })
  })
