import { crc32 } from 'node:zlib'

/**
 * A minimal streaming ZIP writer: entries are stored, not compressed (most files people keep
 * are compressed already), and each file's checksum follows its bytes in a data descriptor,
 * so nothing is buffered. No ZIP64, hence the limits below.
 */

export const ZIP_MAX_BYTES = 4 * 1024 ** 3 - 64 * 1024 ** 2
export const ZIP_MAX_ENTRIES = 65_000

export interface ZipEntry {
  /** Path inside the archive, with "/" between folders. Folders end in "/". */
  name: string
  modified: Date
  /** Absent for folders. */
  open?: () => AsyncIterable<Uint8Array>
}

const UTF8_AND_DESCRIPTOR = 0x0808
const UTF8 = 0x0800

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear())
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

interface Written {
  name: Buffer
  flags: number
  crc: number
  size: number
  offset: number
  time: number
  date: number
  folder: boolean
}

function localHeader(entry: Written): Buffer {
  const header = Buffer.alloc(30)
  header.writeUInt32LE(0x04034b50, 0)
  header.writeUInt16LE(20, 4)
  header.writeUInt16LE(entry.flags, 6)
  header.writeUInt16LE(0, 8) // stored
  header.writeUInt16LE(entry.time, 10)
  header.writeUInt16LE(entry.date, 12)
  // Checksum and sizes: in the data descriptor for files, zero for folders.
  header.writeUInt16LE(entry.name.length, 26)
  return Buffer.concat([header, entry.name])
}

function dataDescriptor(entry: Written): Buffer {
  const descriptor = Buffer.alloc(16)
  descriptor.writeUInt32LE(0x08074b50, 0)
  descriptor.writeUInt32LE(entry.crc, 4)
  descriptor.writeUInt32LE(entry.size, 8)
  descriptor.writeUInt32LE(entry.size, 12)
  return descriptor
}

function centralHeader(entry: Written): Buffer {
  const header = Buffer.alloc(46)
  header.writeUInt32LE(0x02014b50, 0)
  header.writeUInt16LE((3 << 8) | 20, 4) // made by Unix, version 2.0
  header.writeUInt16LE(20, 6)
  header.writeUInt16LE(entry.flags, 8)
  header.writeUInt16LE(0, 10)
  header.writeUInt16LE(entry.time, 12)
  header.writeUInt16LE(entry.date, 14)
  header.writeUInt32LE(entry.crc, 16)
  header.writeUInt32LE(entry.size, 20)
  header.writeUInt32LE(entry.size, 24)
  header.writeUInt16LE(entry.name.length, 28)
  // Unix mode in the high half: drwxr-xr-x or -rw-r--r--, plus the DOS folder flag.
  const mode = entry.folder ? 0o40755 : 0o100644
  header.writeUInt32LE(((mode << 16) | (entry.folder ? 0x10 : 0)) >>> 0, 38)
  header.writeUInt32LE(entry.offset, 42)
  return Buffer.concat([header, entry.name])
}

/** The archive as a stream of bytes. */
export async function* zipStream(entries: Iterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  const written: Written[] = []
  let offset = 0
  for (const entry of entries) {
    const folder = !entry.open
    const { time, date } = dosDateTime(entry.modified)
    const record: Written = {
      name: Buffer.from(folder && !entry.name.endsWith('/') ? `${entry.name}/` : entry.name),
      flags: folder ? UTF8 : UTF8_AND_DESCRIPTOR,
      crc: 0,
      size: 0,
      offset,
      time,
      date,
      folder,
    }
    const header = localHeader(record)
    yield header
    offset += header.length
    if (entry.open) {
      let crc = 0
      for await (const chunk of entry.open()) {
        crc = crc32(chunk, crc)
        record.size += chunk.byteLength
        yield chunk
      }
      record.crc = crc
      offset += record.size
      const descriptor = dataDescriptor(record)
      yield descriptor
      offset += descriptor.length
    }
    if (offset > 0xffffffff) throw new Error('The archive is too large')
    written.push(record)
  }

  const start = offset
  for (const record of written) {
    const header = centralHeader(record)
    yield header
    offset += header.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(written.length, 8)
  end.writeUInt16LE(written.length, 10)
  end.writeUInt32LE(offset - start, 12)
  end.writeUInt32LE(start, 16)
  yield end
}

/** A web stream of the archive, for a `Response`. */
export function zipResponseBody(entries: Iterable<ZipEntry>): ReadableStream<Uint8Array> {
  const iterator = zipStream(entries)
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await iterator.next()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch (error) {
        controller.error(error)
      }
    },
    async cancel() {
      await iterator.return(undefined)
    },
  })
}
