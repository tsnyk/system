import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { blobPath, readTextStart, writeBlob } from '@/apps/files/storage'
import { FilesError } from '@/apps/files/types'
import { resetEnvCache } from '@/lib/env'

let dir: string

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'files-storage-'))
  process.env.FILES_DIR = dir
  resetEnvCache()
})
afterAll(async () => {
  delete process.env.FILES_DIR
  resetEnvCache()
  await rm(dir, { recursive: true, force: true })
})

async function* chunks(...parts: string[]) {
  for (const part of parts) yield Buffer.from(part)
}

describe('blobPath', () => {
  it('joins only our own random names onto the storage folder', () => {
    expect(blobPath('0b8f6d1e-0000-4000-8000-000000000001')).toBe(
      path.join(dir, '0b8f6d1e-0000-4000-8000-000000000001'),
    )
    for (const name of ['../x', '/etc/passwd', 'a', '0b8f6d1e-0000-4000-8000-000000000001/../../x', '']) {
      expect(() => blobPath(name)).toThrow()
    }
  })
})

describe('writeBlob', () => {
  it('writes and hashes the stream, and the file appears only when complete', async () => {
    const blob = '0b8f6d1e-0000-4000-8000-000000000002'
    const result = await writeBlob(blob, chunks('hello ', 'world'), 100)
    expect(result).toEqual({
      size: 11,
      sha256: 'b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9',
    })
    expect(await readFile(path.join(dir, blob), 'utf8')).toBe('hello world')
    expect(await readdir(path.join(dir, '.tmp'))).toEqual([])
    expect(await readTextStart(blob, 5)).toEqual({ text: 'hello', truncated: true, binary: false })
  })

  it('stops at the limit and leaves nothing behind', async () => {
    const blob = '0b8f6d1e-0000-4000-8000-000000000003'
    const error = await writeBlob(blob, chunks('12345', '67890'), 8).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FilesError)
    expect((error as FilesError).status).toBe(413)
    const names = await readdir(dir)
    expect(names).not.toContain(blob)
    expect(await readdir(path.join(dir, '.tmp'))).toEqual([])
  })
})
