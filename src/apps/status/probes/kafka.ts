import { randomInt } from 'node:crypto'

import type { Probe } from '../types'

import { withConnection } from './connection'
import { down, NOT_UNDERSTOOD, ProbeError, up } from './shared'

const API_VERSIONS = 18
const MAX_ANSWER = 64 * 1024

export const kafka: Probe = (config, { signal }) =>
  withConnection(config, signal, async (connection) => {
    const client = Buffer.from('system-status')
    const id = randomInt(0x7fffffff)
    const request = Buffer.alloc(14)
    request.writeInt32BE(10 + client.length, 0)
    request.writeInt16BE(API_VERSIONS, 4)
    request.writeInt32BE(id, 8)
    request.writeInt16BE(client.length, 12)
    connection.write(Buffer.concat([request, client]))

    const length = (await connection.read(4)).readInt32BE(0)
    if (length < 10 || length > MAX_ANSWER) throw new ProbeError(NOT_UNDERSTOOD)
    const answer = await connection.read(length)
    if (answer.readInt32BE(0) !== id) throw new ProbeError(NOT_UNDERSTOOD)
    const error = answer.readInt16BE(4)
    if (error) return down(connection.elapsed(), `The server answered with Kafka error ${error}`)
    return up(connection.elapsed(), 'The broker answers')
  })
