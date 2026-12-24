import { NOT_UNDERSTOOD, ProbeError } from './shared'

/** Whole numbers of 7 bits a byte, as in Minecraft, Protocol Buffers and MQTT. At most 32 bits. */

export function writeVarInt(value: number): Buffer {
  const bytes: number[] = []
  let rest = value >>> 0
  do {
    bytes.push((rest & 0x7f) | (rest > 0x7f ? 0x80 : 0))
    rest >>>= 7
  } while (rest)
  return Buffer.from(bytes)
}

/** `end` is where the next value starts. */
export function varInt(buffer: Buffer, offset = 0): { value: number; end: number } {
  let value = 0
  for (let index = 0; index < 5; index++) {
    const byte = buffer.readUInt8(offset + index)
    value |= (byte & 0x7f) << (7 * index)
    if (byte < 0x80) return { value, end: offset + index + 1 }
  }
  throw new ProbeError(NOT_UNDERSTOOD)
}
