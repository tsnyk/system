import type { Probe } from '../types'

import { readReply, withConnection } from './connection'
import { clean, down, ProbeError, text, up } from './shared'

export const smtp: Probe = (config, { signal }) => {
  const security = text(config, 'security')
  return withConnection(
    config,
    signal,
    async (connection) => {
      const ask = async (command: string | undefined, expected: number) => {
        if (command) connection.write(`${command}\r\n`)
        const { code, text } = await readReply(connection)
        if (code !== expected)
          throw new ProbeError(`The server answered ${clean(`${code} ${text}`)}`)
        return text
      }
      await ask(undefined, 220)
      const offers = await ask('EHLO [127.0.0.1]', 250)
      if (security === 'starttls') {
        if (!/^STARTTLS\s*$/im.test(offers)) {
          return down(connection.elapsed(), 'The server does not offer STARTTLS')
        }
        await ask('STARTTLS', 220)
        await connection.startTls()
        await ask('EHLO [127.0.0.1]', 250)
      }
      const how = { starttls: ' with STARTTLS', tls: ' with TLS' }[security] ?? ''
      return up(connection.elapsed(), `SMTP answers${how}`)
    },
    { tls: security === 'tls', goodbye: 'QUIT\r\n' },
  )
}

export const imap: Probe = (config, { signal }) =>
  withConnection(
    config,
    signal,
    async (connection) => {
      const line = await connection.readLine()
      if (/^\* (OK|PREAUTH)\b/i.test(line)) return up(connection.elapsed(), 'IMAP answers')
      if (/^\* BYE\b/i.test(line)) {
        return down(connection.elapsed(), `The server refused: ${clean(line.slice(6))}`)
      }
      throw new ProbeError('The server does not speak IMAP')
    },
    { goodbye: 'a LOGOUT\r\n' },
  )

export const pop3: Probe = (config, { signal }) =>
  withConnection(
    config,
    signal,
    async (connection) => {
      const line = await connection.readLine()
      if (/^\+OK\b/.test(line)) return up(connection.elapsed(), 'POP3 answers')
      if (/^-ERR\b/.test(line)) {
        return down(connection.elapsed(), `The server refused: ${clean(line.slice(5))}`)
      }
      throw new ProbeError('The server does not speak POP3')
    },
    { goodbye: 'QUIT\r\n' },
  )
