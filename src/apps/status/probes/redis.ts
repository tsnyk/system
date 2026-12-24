import type { Probe } from '../types'

import { withConnection } from './connection'
import { clean, down, secret, text, up } from './shared'

const command = (...parts: string[]) =>
  `*${parts.length}\r\n${parts.map((part) => `$${Buffer.byteLength(part)}\r\n${part}\r\n`).join('')}`

export const redis: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    const password = secret(config, 'password')
    if (password) {
      const username = text(config, 'username')
      connection.write(command('AUTH', ...(username ? [username] : []), password))
      const answer = await connection.readLine()
      if (/^-(WRONGPASS|ERR invalid password)/.test(answer)) {
        return down(connection.elapsed(), 'The server refused the user name or password')
      }
      if (answer !== '+OK') return down(connection.elapsed(), problemOf(answer))
    }
    connection.write(command('PING'))
    const answer = await connection.readLine()
    if (answer === '+PONG') return up(connection.elapsed(), 'PONG')
    if (answer.startsWith('-NOAUTH')) {
      return down(connection.elapsed(), 'The server asks for a password')
    }
    return down(connection.elapsed(), problemOf(answer))
  })

const problemOf = (answer: string) =>
  answer.startsWith('-') ? clean(answer.slice(1)) : 'The server does not speak the Redis protocol'
