import { createHash, createHmac, randomBytes } from 'node:crypto'

import type { Probe } from '../types'

import { down, NOT_UNDERSTOOD, ProbeError, secret, text, up } from './shared'
import { withUdp } from './udp'

const ACCEPT = 2
const REJECT = 3
const CHALLENGE = 11

const md5 = (...parts: Buffer[]) => createHash('md5').update(Buffer.concat(parts)).digest()

export const radius: Probe = (config, context) =>
  withUdp(config, context, async (ask) => {
    const shared = Buffer.from(secret(config, 'secret'))
    const request = accessRequest(shared, text(config, 'username'), secret(config, 'password'))
    const { answer, latencyMs } = await ask(request)

    const length = answer.length >= 20 ? answer.readUInt16BE(2) : 0
    if (length < 20 || length > answer.length || answer[1] !== request[1]) {
      throw new ProbeError(NOT_UNDERSTOOD)
    }
    const proof = md5(
      answer.subarray(0, 4),
      request.subarray(4, 20),
      answer.subarray(20, length),
      shared,
    )
    if (!proof.equals(answer.subarray(4, 20))) {
      return down(latencyMs, 'The server uses another shared secret')
    }
    if (answer[0] === ACCEPT) return up(latencyMs, 'Signed in')
    if (answer[0] === CHALLENGE) return up(latencyMs, 'The server asks for a second factor')
    if (answer[0] === REJECT) {
      return down(latencyMs, 'The server answers, but refused the user name or password')
    }
    throw new ProbeError(NOT_UNDERSTOOD)
  })

function accessRequest(shared: Buffer, username: string, password: string): Buffer {
  const name = Buffer.from(username)
  const plain = Buffer.from(password)
  if (name.length > 253) throw new ProbeError('The user name is too long')
  if (plain.length > 128) throw new ProbeError('The password is too long')

  const authenticator = randomBytes(16)
  const attribute = (type: number, value: Buffer) =>
    Buffer.concat([Buffer.from([type, value.length + 2]), value])
  const packet = Buffer.concat([
    Buffer.from([1, randomBytes(1)[0], 0, 0]),
    authenticator,
    // Message-Authenticator: newer servers refuse requests without it. Filled in below.
    attribute(80, Buffer.alloc(16)),
    attribute(1, name),
    attribute(2, hidePassword(plain, shared, authenticator)),
    attribute(32, Buffer.from('system-status')),
  ])
  packet.writeUInt16BE(packet.length, 2)
  createHmac('md5', shared).update(packet).digest().copy(packet, 22)
  return packet
}

/** RFC 2865, 5.2: blocks of 16 bytes, each mixed with a hash of the one before. */
function hidePassword(password: Buffer, shared: Buffer, authenticator: Buffer): Buffer {
  const hidden = Buffer.alloc(Math.max(16, Math.ceil(password.length / 16) * 16))
  password.copy(hidden)
  let previous = authenticator
  for (let start = 0; start < hidden.length; start += 16) {
    const block = hidden.subarray(start, start + 16)
    md5(shared, previous).forEach((byte, index) => (block[index] ^= byte))
    previous = block
  }
  return hidden
}
