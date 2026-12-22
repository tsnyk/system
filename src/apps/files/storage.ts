import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'

import { getEnv } from '@/lib/env'

import { BLOB_NAME } from './paths'
import { FilesError } from './types'

/** Where the bytes are: FILES_DIR, with unfinished uploads in its `.tmp` folder. */
export const storageDir = () => path.resolve(/* turbopackIgnore: true */ getEnv().FILES_DIR)

/** The file of a blob. Only names that look like our own random names are ever joined on. */
export function blobPath(blob: string, { temporary = false } = {}): string {
  if (!BLOB_NAME.test(blob)) throw new Error('Invalid blob name')
  return temporary ? path.join(storageDir(), '.tmp', blob) : path.join(storageDir(), blob)
}

export const maxFileBytes = () => getEnv().FILES_MAX_FILE_SIZE_MB * 1024 * 1024

export function tooLarge(): FilesError {
  return new FilesError(
    413,
    `This file is too large. The limit is ${getEnv().FILES_MAX_FILE_SIZE_MB} MB.`,
  )
}

export const newBlobName = () => randomUUID()

/**
 * Streams `body` to disk as `blob`, hashing it on the way, and stops as soon as it is larger
 * than `maxBytes`. The file appears under its final name only once it is complete.
 */
export async function writeBlob(
  blob: string,
  body: AsyncIterable<Uint8Array>,
  maxBytes: number,
): Promise<{ size: number; sha256: string }> {
  const temporary = blobPath(blob, { temporary: true })
  await mkdir(path.dirname(temporary), { recursive: true })
  const hash = createHash('sha256')
  let size = 0
  const handle = await open(temporary, 'wx', 0o600)
  try {
    for await (const chunk of body) {
      size += chunk.byteLength
      if (size > maxBytes) throw tooLarge()
      hash.update(chunk)
      await handle.write(chunk)
    }
    await handle.sync()
  } catch (error) {
    await handle.close().catch(() => undefined)
    await rm(temporary, { force: true })
    throw error
  }
  await handle.close()
  await rename(temporary, blobPath(blob))
  return { size, sha256: hash.digest('hex') }
}

/** The bytes of a blob, or of the range `start`–`end` (inclusive), as a web stream. */
export function readBlob(blob: string, range?: { start: number; end: number }): ReadableStream {
  const stream = createReadStream(blobPath(blob), range ?? {})
  return Readable.toWeb(stream) as ReadableStream
}

export async function removeBlob(blob: string): Promise<void> {
  await rm(blobPath(blob), { force: true })
  await rm(blobPath(blob, { temporary: true }), { force: true })
}

/** The bytes of a blob as a Node stream, which is also an async iterable of chunks. */
export const blobChunks = (blob: string) => createReadStream(blobPath(blob))

/** A request body as chunks. Stopping early (a file that is too large) cancels the upload. */
export async function* streamChunks(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader()
  let done = false
  try {
    for (;;) {
      const result = await reader.read()
      if (result.done) {
        done = true
        return
      }
      yield result.value
    }
  } finally {
    if (!done) await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}

/** The start of a blob as text, for previews. `truncated` if there is more. */
export const readTextStart = (blob: string, maxBytes: number) =>
  readTextStartAt(blobPath(blob), maxBytes)

/** The same for any file on disk, by its absolute path. */
export async function readTextStartAt(
  file: string,
  maxBytes: number,
): Promise<{ text: string; truncated: boolean; binary: boolean }> {
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(maxBytes + 1)
    const { bytesRead } = await handle.read(buffer, 0, maxBytes + 1, 0)
    const data = buffer.subarray(0, Math.min(bytesRead, maxBytes))
    return {
      text: new TextDecoder('utf-8', { fatal: false }).decode(data),
      truncated: bytesRead > maxBytes,
      // NUL bytes: not text, whatever the name says.
      binary: data.includes(0),
    }
  } finally {
    await handle.close()
  }
}
