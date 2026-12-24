import type { Probe } from '../types'

import { readReply, withConnection } from './connection'
import { clean, down, ProbeError, up } from './shared'

export const tcp: Probe = (config, { signal }) =>
  withConnection(config, signal, async ({ elapsed }) => up(elapsed(), 'The port is open'))

export const ssh: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    // A server may send other lines before it names itself.
    for (let lines = 0; lines < 20; lines++) {
      const line = await connection.readLine()
      const version = /^SSH-[\d.]+-(.+)$/.exec(line)?.[1]
      if (version) {
        return up(connection.elapsed(), 'SSH answers', { version: clean(version, 100) })
      }
    }
    throw new ProbeError('The server does not speak SSH')
  })

export const ftp: Probe = (config, { signal }) =>
  withConnection(
    config,
    signal,
    async (connection) => {
      const { code, text } = await readReply(connection)
      const answer = clean(`${code} ${text}`)
      return code === 220
        ? up(connection.elapsed(), answer)
        : down(connection.elapsed(), `The server answered ${answer}`)
    },
    { goodbye: 'QUIT\r\n' },
  )
