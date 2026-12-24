import { randomInt } from 'node:crypto'

import type { Probe } from '../types'

import { clean, down, NOT_UNDERSTOOD, ProbeError, secret, text, up } from './shared'
import { withUdp } from './udp'

const SEQUENCE = 0x30
const INTEGER = 0x02
const OCTETS = 0x04
const OID = 0x06
const GET = 0xa0
const RESPONSE = 0xa2

const ERRORS = ['', 'answer too big', 'no such name', 'bad value', 'read only', 'general error']
const NO_VALUE: Record<number, string> = {
  0x05: 'The server has no value there',
  0x80: 'The server does not know this OID',
  0x81: 'The server has no value there',
  0x82: 'The server has no value there',
}

export const snmp: Probe = (config, context) =>
  withUdp(config, context, async (ask) => {
    const id = randomInt(1, 0x7fffffff)
    const number = Buffer.alloc(4)
    number.writeInt32BE(id)
    const zero = encode(INTEGER, Buffer.from([0]))
    const binding = encode(SEQUENCE, encodeOid(text(config, 'oid')), Buffer.from([0x05, 0]))
    const request = encode(
      SEQUENCE,
      encode(INTEGER, Buffer.from([1])), // version 2c
      encode(OCTETS, Buffer.from(secret(config, 'community'))),
      encode(GET, encode(INTEGER, number), zero, zero, encode(SEQUENCE, binding)),
    )
    const { answer, latencyMs } = await ask(request)

    const [, , pdu] = children(expect(read(answer, 0), SEQUENCE))
    const [requestId, error, , bindings] = children(expect(pdu, RESPONSE))
    if (toInteger(requestId) !== BigInt(id)) throw new ProbeError(NOT_UNDERSTOOD)
    const problem = Number(toInteger(error))
    if (problem) return down(latencyMs, `SNMP error: ${ERRORS[problem] ?? problem}`)
    const [first] = children(expect(bindings, SEQUENCE))
    const [, item] = children(expect(first, SEQUENCE))
    if (!item) throw new ProbeError(NOT_UNDERSTOOD)
    if (NO_VALUE[item.tag]) return down(latencyMs, NO_VALUE[item.tag])

    const value = clean(toText(item))
    const expected = text(config, 'expected')
    if (expected && value !== expected) return down(latencyMs, `The value is "${value}"`)
    return up(latencyMs, `Value: ${value}`)
  })

interface Item {
  tag: number
  data: Buffer
  /** where the next item starts */
  end: number
}

function encode(tag: number, ...parts: Buffer[]): Buffer {
  const data = Buffer.concat(parts)
  const { length } = data
  const size = length < 128 ? [length] : [0x82, length >> 8, length & 0xff]
  return Buffer.concat([Buffer.from([tag, ...size]), data])
}

function encodeOid(oid: string): Buffer {
  const parts = oid.replace(/^\./, '').split('.').map(Number)
  const valid = parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 0xffffffff)
  if (!valid || parts.length < 2 || parts[0] > 2 || parts[1] > 39) {
    throw new ProbeError('The OID is not valid')
  }
  const bytes = [parts[0] * 40 + parts[1]]
  for (const part of parts.slice(2)) {
    const digits = [part % 128]
    for (let rest = Math.floor(part / 128); rest; rest = Math.floor(rest / 128)) {
      digits.unshift((rest % 128) | 0x80)
    }
    bytes.push(...digits)
  }
  return encode(OID, Buffer.from(bytes))
}

function read(buffer: Buffer, offset: number): Item {
  const tag = buffer.readUInt8(offset)
  let length = buffer.readUInt8(offset + 1)
  let start = offset + 2
  if (length > 0x80) {
    const size = length & 0x7f
    if (size > 4) throw new ProbeError(NOT_UNDERSTOOD)
    length = buffer.readUIntBE(start, size)
    start += size
  }
  const end = start + length
  if (end > buffer.length) throw new ProbeError(NOT_UNDERSTOOD)
  return { tag, data: buffer.subarray(start, end), end }
}

function children({ data }: Item): Item[] {
  const items: Item[] = []
  for (let offset = 0; offset < data.length; offset = items.at(-1)!.end) {
    items.push(read(data, offset))
  }
  return items
}

function expect(item: Item | undefined, tag: number): Item {
  if (item?.tag !== tag) throw new ProbeError(NOT_UNDERSTOOD)
  return item
}

function toInteger(item: Item | undefined, signed = true): bigint {
  if (!item?.data.length || item.data.length > 9) throw new ProbeError(NOT_UNDERSTOOD)
  const value = BigInt(`0x${item.data.toString('hex')}`)
  return signed ? BigInt.asIntN(item.data.length * 8, value) : value
}

function toText(item: Item): string {
  switch (item.tag) {
    case INTEGER:
      return String(toInteger(item))
    case 0x41: // Counter32
    case 0x42: // Gauge32
    case 0x43: // TimeTicks
    case 0x46: // Counter64
      return String(toInteger(item, false))
    case 0x40: // IpAddress
      return item.data.join('.')
    case OID:
      return decodeOid(item.data)
    default:
      return item.data.toString('utf8')
  }
}

function decodeOid(data: Buffer): string {
  const parts: number[] = []
  let part = 0
  for (const byte of data) {
    part = part * 128 + (byte & 0x7f)
    if (byte < 0x80) {
      parts.push(part)
      part = 0
    }
  }
  const first = Math.min(2, Math.floor((parts[0] ?? 0) / 40))
  return [first, (parts[0] ?? 0) - first * 40, ...parts.slice(1)].join('.')
}
