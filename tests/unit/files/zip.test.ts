import { crc32 } from 'node:zlib'

import { describe, expect, it } from 'vitest'

import { zipStream } from '@/apps/files/zip'

async function collect(stream: AsyncIterable<Uint8Array>): Promise<Buffer> {
  const chunks: Uint8Array[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks)
}

async function* bytes(text: string) {
  yield Buffer.from(text.slice(0, 2))
  yield Buffer.from(text.slice(2))
}

/** Reads the central directory, as unzip tools do. */
function readZip(zip: Buffer) {
  const end = zip.length - 22
  expect(zip.readUInt32LE(end)).toBe(0x06054b50)
  const count = zip.readUInt16LE(end + 10)
  let offset = zip.readUInt32LE(end + 16)
  const entries = []
  for (let i = 0; i < count; i++) {
    expect(zip.readUInt32LE(offset)).toBe(0x02014b50)
    const crc = zip.readUInt32LE(offset + 16)
    const size = zip.readUInt32LE(offset + 24)
    const nameLength = zip.readUInt16LE(offset + 28)
    const local = zip.readUInt32LE(offset + 42)
    const name = zip.toString('utf8', offset + 46, offset + 46 + nameLength)
    expect(zip.readUInt32LE(local)).toBe(0x04034b50)
    const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    entries.push({ name, crc, data: zip.subarray(dataStart, dataStart + size) })
    offset += 46 + nameLength
  }
  return entries
}

describe('zipStream', () => {
  it('writes folders and files that unzip tools can read back', async () => {
    const zip = await collect(
      zipStream([
        { name: 'Trip', modified: new Date('2026-03-01T10:00:00') },
        { name: 'Trip/day 1.txt', modified: new Date('2026-03-01T10:00:00'), open: () => bytes('hello') },
        { name: 'รูป.txt', modified: new Date('2026-03-02T10:00:00'), open: () => bytes('') },
      ]),
    )
    const entries = readZip(zip)
    expect(entries.map((entry) => entry.name)).toEqual(['Trip/', 'Trip/day 1.txt', 'รูป.txt'])
    expect(entries[1].data.toString()).toBe('hello')
    expect(entries[1].crc).toBe(crc32(Buffer.from('hello')))
    expect(entries[2].data.length).toBe(0)
  })
})
