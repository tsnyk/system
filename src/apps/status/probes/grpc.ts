import { connect, constants, type IncomingHttpHeaders } from 'node:http2'
import { isIPv6 } from 'node:net'

import type { Probe } from '../types'

import {
  down,
  flag,
  hostOf,
  integer,
  NOT_UNDERSTOOD,
  ProbeError,
  stopwatch,
  text,
  up,
} from './shared'
import { varInt, writeVarInt } from './varint'

const MAX_ANSWER = 64 * 1024
const SERVING = ['unknown', 'serving', 'not serving', 'unknown service']

/** Asks `grpc.health.v1.Health/Check`, the standard health check of gRPC servers. */
export const grpc: Probe = async (config, { signal }) => {
  const host = hostOf(config)
  const authority = `${isIPv6(host) ? `[${host}]` : host}:${integer(config, 'port')}`
  const elapsed = stopwatch()
  const session = connect(`${flag(config, 'tls') ? 'https' : 'http'}://${authority}`, {
    rejectUnauthorized: !flag(config, 'ignoreTlsErrors'),
  })
  const abort = () => session.destroy(signal.reason)
  signal.addEventListener('abort', abort)
  try {
    const { status, grpcStatus, body } = await new Promise<Answer>((resolve, reject) => {
      session.on('error', reject)
      session.on('close', () => reject(new ProbeError('The server closed the connection')))
      const stream = session.request({
        ':method': 'POST',
        ':path': '/grpc.health.v1.Health/Check',
        'content-type': 'application/grpc',
        te: 'trailers',
      })
      const answer: Answer = { body: Buffer.alloc(0) }
      const readHeaders = (headers: IncomingHttpHeaders) => {
        answer.status ??= Number(headers[':status'])
        if (headers['grpc-status'] !== undefined) answer.grpcStatus = Number(headers['grpc-status'])
      }
      stream.on('response', readHeaders)
      stream.on('trailers', readHeaders)
      stream.on('data', (chunk: Buffer) => {
        answer.body = Buffer.concat([answer.body, chunk])
        if (answer.body.length > MAX_ANSWER) reject(new ProbeError('The answer is too long'))
      })
      // The reason is inside when the whole connection failed.
      stream.on('error', (error) => reject(error.cause ?? error))
      stream.on('end', () => setImmediate(resolve, answer))
      stream.end(encode(text(config, 'service')))
    })

    if (status !== constants.HTTP_STATUS_OK || grpcStatus === undefined) {
      return down(elapsed(), 'The server does not speak gRPC')
    }
    if (grpcStatus === 5) return down(elapsed(), 'The server does not know this service')
    if (grpcStatus === 12) return down(elapsed(), 'The server has no gRPC health check')
    if (grpcStatus !== 0)
      return down(elapsed(), `The server answered with gRPC error ${grpcStatus}`)
    const serving = decode(body)
    const message = `The service is ${SERVING[serving] ?? 'in an unknown state'}`
    return serving === 1 ? up(elapsed(), message) : down(elapsed(), message)
  } finally {
    signal.removeEventListener('abort', abort)
    session.destroy()
  }
}

interface Answer {
  status?: number
  grpcStatus?: number
  body: Buffer
}

/** `HealthCheckRequest { string service = 1; }` in a gRPC frame */
function encode(service: string): Buffer {
  const name = Buffer.from(service)
  const message = name.length
    ? Buffer.concat([Buffer.from([0x0a]), writeVarInt(name.length), name])
    : name
  const frame = Buffer.alloc(5)
  frame.writeUInt32BE(message.length, 1)
  return Buffer.concat([frame, message])
}

/** `HealthCheckResponse { ServingStatus status = 1; }`; protobuf leaves out a 0. */
function decode(body: Buffer): number {
  const length = body.readUInt32BE(1)
  if (body[0] !== 0 || body.length < 5 + length) throw new ProbeError(NOT_UNDERSTOOD)
  if (length === 0) return 0
  if (body[5] !== 0x08) throw new ProbeError(NOT_UNDERSTOOD)
  return varInt(body, 6).value
}
