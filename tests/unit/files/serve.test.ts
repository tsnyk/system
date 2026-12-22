import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { mimeFor, previewKind, servedAs } from '@/apps/files/mime'
import { contentDisposition, fileResponse, parseRange } from '@/apps/files/serve'
import type { StoredFile } from '@/apps/files/types'
import { resetEnvCache } from '@/lib/env'

const BLOB = '0b8f6d1e-0000-4000-8000-000000000001'
let dir: string

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'files-serve-'))
  process.env.FILES_DIR = dir
  resetEnvCache()
  await writeFile(path.join(dir, BLOB), '0123456789')
})
afterAll(async () => {
  delete process.env.FILES_DIR
  resetEnvCache()
  await rm(dir, { recursive: true, force: true })
})

const file = (name: string, mime = mimeFor(name)): StoredFile => ({
  path: `docs/${name}`,
  name,
  kind: 'file',
  blob: BLOB,
  size: 10,
  mime,
  sha256: 'abc123',
  childCount: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
})

const get = (headers: Record<string, string> = {}, method = 'GET') =>
  new Request('https://system.test/-/files/raw', { method, headers })

describe('parseRange', () => {
  it('reads single byte ranges', () => {
    expect(parseRange(null, 10)).toBeNull()
    expect(parseRange('bytes=0-4', 10)).toEqual({ start: 0, end: 4 })
    expect(parseRange('bytes=5-', 10)).toEqual({ start: 5, end: 9 })
    expect(parseRange('bytes=-3', 10)).toEqual({ start: 7, end: 9 })
    expect(parseRange('bytes=-30', 10)).toEqual({ start: 0, end: 9 })
    expect(parseRange('bytes=8-100', 10)).toEqual({ start: 8, end: 9 })
  })

  it('ignores what it does not support and refuses what cannot be sent', () => {
    expect(parseRange('bytes=0-1,4-5', 10)).toBeNull()
    expect(parseRange('items=0-1', 10)).toBeNull()
    expect(parseRange('bytes=5-2', 10)).toBeNull()
    expect(parseRange('bytes=10-', 10)).toBe('unsatisfiable')
    expect(parseRange('bytes=-0', 10)).toBe('unsatisfiable')
    expect(parseRange('bytes=0-', 0)).toBe('unsatisfiable')
  })
})

describe('contentDisposition', () => {
  it('quotes any name safely', () => {
    expect(contentDisposition('a "b".txt', false)).toBe(
      `attachment; filename="a _b_.txt"; filename*=UTF-8''a%20%22b%22.txt`,
    )
    expect(contentDisposition('รูป.jpg', true)).toMatch(/^inline; filename="___\.jpg"; filename\*=UTF-8''%E0/)
    expect(contentDisposition('x\r\nSet-Cookie: a.txt', false)).not.toMatch(/[\r\n]/)
  })
})

describe('mime', () => {
  it('never lets a browser run stored files', () => {
    expect(servedAs('page.html', 'text/html')).toEqual({ type: 'text/plain; charset=utf-8', inline: true })
    expect(servedAs('logo.svg', 'image/svg+xml').type).toBe('text/plain; charset=utf-8')
    expect(servedAs('app.exe', 'application/octet-stream')).toEqual({
      type: 'application/octet-stream',
      inline: false,
    })
    expect(previewKind('photo.JPG', mimeFor('photo.JPG'))).toBe('image')
    expect(previewKind('notes.md', mimeFor('notes.md'))).toBe('text')
    expect(previewKind('a.pdf', mimeFor('a.pdf'))).toBe('pdf')
  })
})

describe('fileResponse', () => {
  it('sends the whole file with its type, length and checksum', async () => {
    const response = fileResponse(get(), file('a.txt'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(response.headers.get('content-length')).toBe('10')
    expect(response.headers.get('etag')).toBe('"abc123"')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-security-policy')).toContain('sandbox')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await response.text()).toBe('0123456789')
  })

  it('sends ranges', async () => {
    const response = fileResponse(get({ range: 'bytes=2-5' }), file('a.bin'))
    expect(response.status).toBe(206)
    expect(response.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(response.headers.get('content-length')).toBe('4')
    expect(await response.text()).toBe('2345')

    const tooFar = fileResponse(get({ range: 'bytes=20-' }), file('a.bin'))
    expect(tooFar.status).toBe(416)
    expect(tooFar.headers.get('content-range')).toBe('bytes */10')
  })

  it('ignores a range for a file that changed since', async () => {
    const response = fileResponse(get({ range: 'bytes=2-5', 'if-range': '"old"' }), file('a.bin'))
    expect(response.status).toBe(200)
    await response.body?.cancel()
  })

  it('answers conditional requests and HEAD without a body', async () => {
    expect(fileResponse(get({ 'if-none-match': '"abc123"' }), file('a.txt')).status).toBe(304)
    const head = fileResponse(get({}, 'HEAD'), file('a.txt'))
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
  })

  it('makes unknown types downloads, and downloads on request', () => {
    expect(fileResponse(get(), file('a.bin')).headers.get('content-disposition')).toMatch(/^attachment;/)
    expect(fileResponse(get(), file('a.jpg')).headers.get('content-disposition')).toMatch(/^inline;/)
    expect(
      fileResponse(get(), file('a.jpg'), { download: true }).headers.get('content-disposition'),
    ).toMatch(/^attachment;/)
  })
})
