import { isIP, Socket } from 'node:net'

import { Client } from 'pg'

import type { MonitorConfig } from '../monitor-types'
import type { Probe } from '../types'

import { Connection } from './connection'
import {
  clean,
  down,
  explain,
  flag,
  hostOf,
  integer,
  NOT_UNDERSTOOD,
  ProbeError,
  secret,
  stopwatch,
  text,
  up,
} from './shared'

const MAX_ANSWER = 64 * 1024

/** Signs in and asks a question; without a user name it only checks that the server lets us in. */
export const postgres: Probe = (config, { signal }) =>
  text(config, 'username') ? signIn(config, signal) : knock(config, signal)

async function signIn(config: MonitorConfig, signal: AbortSignal) {
  const host = hostOf(config)
  const username = text(config, 'username')
  const socket = new Socket()
  const elapsed = stopwatch()
  const client = new Client({
    host,
    port: integer(config, 'port'),
    user: username,
    // Set in any case: the client would otherwise look for them in the environment of the app.
    password: secret(config, 'password'),
    database: text(config, 'database') || username,
    application_name: 'system-status',
    stream: () => socket,
    ssl: flag(config, 'tls') && {
      rejectUnauthorized: !flag(config, 'ignoreTlsErrors'),
      ...(!isIP(host) && { servername: host }),
    },
  })
  client.on('error', () => {})
  const abort = () => socket.destroy()
  signal.addEventListener('abort', abort)
  try {
    await client.connect()
    const { rows } = await client.query('SHOW server_version')
    const version = clean(String(rows[0]?.server_version ?? ''), 100)
    const latencyMs = elapsed()
    await client.end()
    return up(latencyMs, 'Signed in', version ? { version } : undefined)
  } catch (error) {
    const { code, severity, message } = error as { code?: string; severity?: string } & Error
    // Only errors that the server sent have a severity.
    if (severity) return down(elapsed(), clean(message) || `Error ${code}`)
    if (/non-empty string/.test(message)) throw new ProbeError('The server asks for a password')
    if (/not support SSL/.test(message)) throw new ProbeError('The server does not offer TLS')
    if (/terminated/.test(message)) throw new ProbeError('The server closed the connection')
    throw new ProbeError(explain(error))
  } finally {
    signal.removeEventListener('abort', abort)
    socket.destroy()
  }
}

async function knock(config: MonitorConfig, signal: AbortSignal) {
  const connection = await Connection.open(config, signal, { tls: false })
  try {
    if (flag(config, 'tls')) {
      connection.write(startup(80877103))
      if ((await connection.read(1)).toString() !== 'S') {
        throw new ProbeError('The server does not offer TLS')
      }
      await connection.startTls()
    }
    connection.write(startup(196608, `user\0postgres\0database\0postgres\0\0`))
    const head = await connection.read(5)
    const length = head.readUInt32BE(1) - 4
    if (length < 0 || length > MAX_ANSWER) throw new ProbeError(NOT_UNDERSTOOD)
    const body = await connection.read(length)
    const { certExpiresAt } = connection
    const details = certExpiresAt ? { certExpiresAt } : undefined
    if (head[0] === 0x52) return up(connection.elapsed(), 'The server accepts sign-ins', details)
    if (head[0] !== 0x45) throw new ProbeError(NOT_UNDERSTOOD)

    const fields = new Map(
      body
        .toString('utf8')
        .split('\0')
        .filter(Boolean)
        .map((field) => [field[0], field.slice(1)]),
    )
    // 28…: sign-in refused, 3D…: no such database. We gave no real ones, and the server works.
    if (/^(28|3D)/.test(fields.get('C') ?? '')) {
      return up(connection.elapsed(), 'The server answers', details)
    }
    return down(connection.elapsed(), clean(fields.get('M') ?? '') || NOT_UNDERSTOOD, details)
  } finally {
    connection.close()
  }
}

function startup(code: number, parameters = ''): Buffer {
  const packet = Buffer.alloc(8 + parameters.length)
  packet.writeUInt32BE(packet.length, 0)
  packet.writeUInt32BE(code, 4)
  packet.write(parameters, 8, 'latin1')
  return packet
}
