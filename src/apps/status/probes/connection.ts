import net from 'node:net'
import tls from 'node:tls'

import type { MonitorConfig } from '../monitor-types'
import type { CheckResult } from '../types'

import { flag, hostOf, integer, ProbeError, stopwatch } from './shared'

const MAX_BUFFER = 1024 * 1024
const CLOSED = 'The server closed the connection'

/** Node gives each address of a host only 250 ms, too little for servers far away. */
export const ATTEMPT_TIMEOUT_MS = 1000

/** A TCP or TLS connection that is read in steps. */
export class Connection {
  /** milliseconds since it began to connect */
  readonly elapsed = stopwatch()
  certExpiresAt?: string
  /** why the certificate is not trusted, when `ignoreTlsErrors` let it pass */
  certError?: Error
  private buffer: Buffer = Buffer.alloc(0)
  private failure?: Error
  private wake?: () => void

  private constructor(
    private socket: net.Socket,
    private readonly host: string,
    private readonly ignoreTlsErrors: boolean,
    private readonly signal: AbortSignal,
  ) {
    signal.addEventListener('abort', this.abort)
  }

  static async open(
    config: MonitorConfig,
    signal: AbortSignal,
    options: { tls?: boolean; ignoreTlsErrors?: boolean } = {},
  ): Promise<Connection> {
    signal.throwIfAborted()
    const host = hostOf(config)
    const socket = net.connect({
      host,
      port: integer(config, 'port'),
      autoSelectFamilyAttemptTimeout: ATTEMPT_TIMEOUT_MS,
    })
    const ignore = options.ignoreTlsErrors ?? flag(config, 'ignoreTlsErrors')
    const connection = new Connection(socket, host, ignore, signal)
    try {
      await connection.ready('connect')
      if (options.tls ?? flag(config, 'tls')) await connection.startTls()
      return connection
    } catch (error) {
      connection.close()
      throw error
    }
  }

  /** Continues with TLS on the same connection, as STARTTLS asks for. */
  async startTls(): Promise<void> {
    // Whatever came before the handshake could be from someone in between.
    if (this.buffer.length) throw new ProbeError('The server sent data before the TLS handshake')
    const plain = this.socket
    for (const event of ['data', 'end', 'close']) plain.removeAllListeners(event)
    const socket = tls.connect({
      socket: plain,
      host: this.host,
      servername: net.isIP(this.host) ? undefined : this.host,
      rejectUnauthorized: !this.ignoreTlsErrors,
    })
    this.socket = socket
    await this.ready('secureConnect')
    this.certError = socket.authorizationError
    const validTo = Date.parse(socket.getPeerCertificate().valid_to)
    if (validTo) this.certExpiresAt = new Date(validTo).toISOString()
  }

  private ready(event: 'connect' | 'secureConnect'): Promise<void> {
    const { socket } = this
    return new Promise((resolve, reject) => {
      socket.once(event, resolve)
      this.wake = () => this.failure && reject(this.failure)
      socket.on('error', (error) => this.fail(error))
      socket.on('end', () => this.fail(new ProbeError(CLOSED)))
      socket.on('close', () => this.fail(new ProbeError(CLOSED)))
      socket.on('data', (chunk: Buffer) => {
        this.buffer = Buffer.concat([this.buffer, chunk])
        if (this.buffer.length > MAX_BUFFER) {
          this.fail(new ProbeError('The answer is too long'))
          socket.destroy()
        }
        this.wake?.()
      })
    })
  }

  private fail(error: Error) {
    this.failure ??= error
    this.wake?.()
  }

  private abort = () => {
    this.fail(this.signal.reason)
    this.socket.destroy()
  }

  private async more() {
    if (this.failure) throw this.failure
    await new Promise<void>((resolve) => (this.wake = resolve))
  }

  write(data: Buffer | string) {
    // Errors arrive as an event; the next read reports them.
    if (this.socket.writable) this.socket.write(data)
  }

  /** Exactly this many bytes. */
  async read(length: number): Promise<Buffer> {
    if (length > MAX_BUFFER) throw new ProbeError('The answer is too long')
    while (this.buffer.length < length) await this.more()
    const data = this.buffer.subarray(0, length)
    this.buffer = this.buffer.subarray(length)
    return data
  }

  /** One line, without its line break. */
  async readLine(max = 4096): Promise<string> {
    for (;;) {
      const end = this.buffer.indexOf(10)
      if (end > max || (end < 0 && this.buffer.length > max)) {
        throw new ProbeError('The answer is not the expected text')
      }
      if (end >= 0) {
        const line = this.buffer.toString('utf8', 0, end).replace(/\r$/, '')
        this.buffer = this.buffer.subarray(end + 1)
        return line
      }
      await this.more()
    }
  }

  /** `goodbye` is sent first, so that the server does not log a broken connection. */
  close(goodbye?: Buffer | string) {
    this.signal.removeEventListener('abort', this.abort)
    const { socket } = this
    if (goodbye && socket.writable && !this.failure) {
      socket.end(goodbye, () => socket.destroy())
      // Only when the server does not read.
      setTimeout(() => socket.destroy(), 500).unref()
    } else socket.destroy()
  }
}

/** Connects as the settings say, and closes the connection whatever happens. */
export async function withConnection(
  config: MonitorConfig,
  signal: AbortSignal,
  talk: (connection: Connection) => Promise<CheckResult>,
  options: { tls?: boolean; goodbye?: Buffer | string } = {},
): Promise<CheckResult> {
  const connection = await Connection.open(config, signal, options)
  let goodbye: Buffer | string | undefined
  try {
    const result = await talk(connection)
    goodbye = options.goodbye
    const { certExpiresAt } = connection
    return certExpiresAt ? { ...result, details: { certExpiresAt, ...result.details } } : result
  } finally {
    connection.close(goodbye)
  }
}

/** An answer such as `220-Hello`, `220 Ready`, as SMTP and FTP send it. */
export async function readReply(connection: Connection): Promise<{ code: number; text: string }> {
  const lines = [await connection.readLine()]
  const code = /^(\d{3})(?:[ -]|$)/.exec(lines[0])?.[1]
  if (!code) throw new ProbeError('The answer is not the expected text')
  while (!lines.at(-1)!.startsWith(`${code} `) && lines.at(-1) !== code) {
    if (lines.length === 100) throw new ProbeError('The answer is too long')
    lines.push(await connection.readLine())
  }
  return {
    code: Number(code),
    text: lines.map((line) => line.replace(/^\d{3}[ -]/, '')).join('\n'),
  }
}
