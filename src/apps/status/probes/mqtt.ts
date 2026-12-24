import { randomBytes } from 'node:crypto'

import type { Probe } from '../types'

import { withConnection } from './connection'
import { down, NOT_UNDERSTOOD, ProbeError, secret, text, up } from './shared'
import { writeVarInt } from './varint'

const REFUSED = [
  '',
  'The server does not speak MQTT 3.1.1',
  'The server refused the client name',
  'The server is not available',
  'The server refused the user name or password',
  'The server asks for a user name and password, or does not allow this user',
]
const DISCONNECT = Buffer.from([0xe0, 0])

export const mqtt: Probe = (config, { signal }) =>
  withConnection(
    config,
    signal,
    async (connection) => {
      connection.write(connect(text(config, 'username'), secret(config, 'password')))
      const answer = await connection.read(4)
      if (answer[0] !== 0x20 || answer[1] !== 2) throw new ProbeError(NOT_UNDERSTOOD)
      const code = answer[3]
      if (code === 0) return up(connection.elapsed(), 'Connected')
      return down(connection.elapsed(), REFUSED[code] ?? NOT_UNDERSTOOD)
    },
    { goodbye: DISCONNECT },
  )

function connect(username: string, password: string): Buffer {
  const string = (value: string) => {
    const data = Buffer.from(value)
    const length = Buffer.alloc(2)
    length.writeUInt16BE(data.length)
    return Buffer.concat([length, data])
  }
  const hasUser = Boolean(username || password)
  // clean session, password, user name; 30 s keep-alive
  const flags = 0x02 | (password ? 0x40 : 0) | (hasUser ? 0x80 : 0)
  const data = Buffer.concat([
    string('MQTT'),
    Buffer.from([4, flags, 0, 30]),
    string(`status-${randomBytes(6).toString('hex')}`),
    ...(hasUser ? [string(username)] : []),
    ...(password ? [string(password)] : []),
  ])
  return Buffer.concat([Buffer.from([0x10]), writeVarInt(data.length), data])
}
