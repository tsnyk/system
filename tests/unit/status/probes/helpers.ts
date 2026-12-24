import { execFileSync } from 'node:child_process'
import { createSocket, type RemoteInfo } from 'node:dgram'
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net'

import { afterEach } from 'vitest'

import type { MonitorConfig, MonitorType } from '@/apps/status/monitor-types'
import { runProbe } from '@/apps/status/probes'

/** Fake servers on this computer. They close after each test. */

const cleanups: (() => unknown)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** The computer that runs the tests may be busy. */
const PATIENCE = 8000

export const check = (type: MonitorType, config: MonitorConfig, timeoutMs = PATIENCE) =>
  runProbe(type, { host: '127.0.0.1', ...config }, { timeoutMs })

/** Listens on a random port and gives it. */
export async function listen(server: Server): Promise<number> {
  const sockets = new Set<Socket>()
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('error', () => {})
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => {
    for (const socket of sockets) socket.destroy()
    return new Promise((resolve) => server.close(resolve))
  })
  return (server.address() as AddressInfo).port
}

export const tcpServer = (talk: (socket: Socket) => void) => listen(createServer(talk))

/** Sends the answers one by one, each after something was received. */
export const answering = (...answers: (Buffer | string)[]) =>
  tcpServer((socket) => {
    const rest = [...answers]
    socket.on('data', () => {
      const answer = rest.shift()
      if (answer !== undefined) socket.write(answer)
    })
  })

export const greeting = (text: Buffer | string) => tcpServer((socket) => void socket.write(text))

export async function udpServer(
  answer: (message: Buffer, from: RemoteInfo) => Buffer | undefined,
): Promise<number> {
  const socket = createSocket('udp4')
  socket.on('message', (message, from) => {
    const data = answer(message, from)
    if (data) socket.send(data, from.port, from.address)
  })
  await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve))
  cleanups.push(() => new Promise<void>((resolve) => socket.close(() => resolve())))
  return socket.address().port
}

/** A port nobody listens on. */
export async function closedPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  await new Promise((resolve) => server.close(resolve))
  return port
}

/** A self-signed certificate for localhost, made for this run. */
export function certificate(days: number): { key: string; cert: string } {
  const pem = execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
      ...['-days', String(days), '-subj', '/CN=localhost'],
      ...['-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', '-', '-out', '-'],
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  ).toString()
  const [key] = /-----BEGIN PRIVATE KEY[^]+?END PRIVATE KEY-----/.exec(pem)!
  const [cert] = /-----BEGIN CERTIFICATE[^]+?END CERTIFICATE-----/.exec(pem)!
  return { key, cert }
}
