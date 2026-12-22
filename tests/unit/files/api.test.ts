import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { createFilesApi, type FilesApiDeps } from '@/apps/files/api/router'
import { FilesError, type FileNode, type StoredFile } from '@/apps/files/types'
import { resetEnvCache } from '@/lib/env'

const READ = 'unit-read-secret-0123456789abcdef0123456789'
const WRITE = 'unit-write-secret-0123456789abcdef012345678'

const node = (path: string, kind: 'folder' | 'file' = 'folder'): FileNode => ({
  path,
  name: path.split('/').at(-1)!,
  kind,
  size: kind === 'file' ? 5 : null,
  mime: kind === 'file' ? 'text/plain' : null,
  sha256: kind === 'file' ? 'abc' : null,
  childCount: kind === 'folder' ? 0 : null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})
const stored = (path: string): StoredFile =>
  ({ ...node(path, 'file'), blob: '0b8f6d1e-0000-4000-8000-000000000001' }) as StoredFile

const repo = {
  get: vi.fn(async (path: string) => (path === 'Docs' ? node('Docs') : path === 'Docs/a.txt' ? node(path, 'file') : null)),
  list: vi.fn(async (path: string) => (path === '' || path === 'Docs' ? [node('Docs/a.txt', 'file')] : null)),
  search: vi.fn(async () => [node('Docs/a.txt', 'file')]),
  stats: vi.fn(async () => ({ folders: 1, files: 1, bytes: 5 })),
  createFolder: vi.fn(async (parent: string, name: string) => node(parent ? `${parent}/${name}` : name)),
  move: vi.fn(async (path: string, to: { folder?: string; name?: string }) =>
    node([to.folder ?? 'Docs', to.name ?? path.split('/').at(-1)].filter(Boolean).join('/'), 'file'),
  ),
}
const deps: FilesApiDeps = {
  repo: repo as unknown as FilesApiDeps['repo'],
  uploadFile: vi.fn(async ({ name }) => ({ node: stored(name), created: true })),
  deletePath: vi.fn(async (path: string) => {
    if (path === '') throw new FilesError(400, 'The top folder cannot be deleted.')
    return { files: 1, folders: 0 }
  }),
  openStoredFile: vi.fn(async (path: string) => {
    throw new FilesError(404, `no ${path}`)
  }),
  zipFolder: vi.fn(),
}
const api = createFilesApi(deps)

beforeAll(() => {
  process.env.SYSTEM_API_WRITE_KEYS = WRITE
  resetEnvCache()
})
afterAll(() => {
  delete process.env.SYSTEM_API_WRITE_KEYS
  resetEnvCache()
})
beforeEach(() => vi.clearAllMocks())

async function call(method: string, rest: string, { key = WRITE as string | null, body = undefined as BodyInit | undefined } = {}) {
  const request = new Request(`https://system.test/-/files/api/v1/${rest}`, {
    method,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body,
    // @ts-expect-error Node needs this for streamed bodies
    duplex: 'half',
  })
  const response = await api(request)
  const text = await response.text()
  return { status: response.status, headers: response.headers, json: text ? JSON.parse(text) : null }
}

describe('Files API: keys', () => {
  it('needs a key for every path, known or not', async () => {
    for (const [method, rest] of [['GET', 'tree'], ['GET', 'raw/a.txt'], ['PUT', 'raw/a.txt'], ['GET', 'nope']]) {
      const { status, headers } = await call(method, rest, { key: null })
      expect(status).toBe(401)
      expect(headers.get('www-authenticate')).toContain('files-api')
    }
    expect(repo.list).not.toHaveBeenCalled()
  })

  it('lets read keys read but not change anything', async () => {
    expect((await call('GET', 'tree/Docs', { key: READ })).status).toBe(200)
    for (const [method, rest] of [['PUT', 'raw/a.txt'], ['POST', 'tree/New'], ['PATCH', 'tree/Docs'], ['DELETE', 'tree/Docs']]) {
      const { status, json } = await call(method, rest, { key: READ, body: method === 'PATCH' ? '{"name":"x"}' : undefined })
      expect(status).toBe(403)
      expect(json.error.code).toBe('FORBIDDEN')
    }
    expect(deps.uploadFile).not.toHaveBeenCalled()
    expect(deps.deletePath).not.toHaveBeenCalled()
    expect(repo.createFolder).not.toHaveBeenCalled()
    expect(repo.move).not.toHaveBeenCalled()
  })
})

describe('Files API: paths', () => {
  it('refuses encoded traversal, separators and control characters', async () => {
    // URL parsing already resolves "%2e%2e" segments, which then leave the API's paths: 404.
    for (const rest of ['raw/%2e%2e/etc/passwd', 'raw/a/%2e%2e/%2e%2e/b', 'tree/%2e%2e', 'tree/.%2e']) {
      expect((await call('GET', rest)).status, rest).toBe(404)
    }
    for (const rest of ['tree/a%2Fb', 'raw/a%2F%2e%2e%2Fb', 'raw/a%5C..%5Cb', 'tree/%00', 'raw/%E0%A4%A']) {
      const { status, json } = await call('GET', rest)
      expect(status, rest).toBe(400)
      expect(json.error.code).toBe('BAD_REQUEST')
    }
    expect(deps.openStoredFile).not.toHaveBeenCalled()
    expect(repo.get).not.toHaveBeenCalled()
  })

  it('decodes each name of the path', async () => {
    await call('GET', 'raw/My%20Docs/a%23b.txt')
    expect(deps.openStoredFile).toHaveBeenCalledWith('My Docs/a#b.txt')
  })
})

describe('Files API: tree', () => {
  it('lists a folder with links to each child', async () => {
    const { status, json } = await call('GET', 'tree/Docs')
    expect(status).toBe(200)
    expect(json.data.path).toBe('Docs')
    expect(json.data.children[0].links.raw).toBe('/-/files/api/v1/raw/Docs/a.txt')
  })

  it('lists the top folder', async () => {
    const { json } = await call('GET', 'tree')
    expect(repo.list).toHaveBeenCalledWith('')
    expect(json.data.children).toHaveLength(1)
  })

  it('shows a file’s details, and 404s what does not exist', async () => {
    expect((await call('GET', 'tree/Docs/a.txt')).json.data.kind).toBe('file')
    expect((await call('GET', 'tree/Missing')).status).toBe(404)
  })

  it('creates folders', async () => {
    const { status } = await call('POST', 'tree/Docs/New%20one')
    expect(status).toBe(201)
    expect(repo.createFolder).toHaveBeenCalledWith('Docs', 'New one')
  })

  it('renames and moves, checking the new name and folder', async () => {
    await call('PATCH', 'tree/Docs/a.txt', { body: JSON.stringify({ name: 'b.txt', folder: '/Archive/' }) })
    expect(repo.move).toHaveBeenCalledWith('Docs/a.txt', { name: 'b.txt', folder: 'Archive' })
    expect((await call('PATCH', 'tree/Docs/a.txt', { body: '{"name":"../x"}' })).status).toBe(400)
    expect((await call('PATCH', 'tree/Docs/a.txt', { body: '{"folder":"../.."}' })).status).toBe(400)
    expect((await call('PATCH', 'tree/Docs/a.txt', { body: '{}' })).status).toBe(400)
  })

  it('deletes, but never the top folder', async () => {
    expect((await call('DELETE', 'tree/Docs')).json.data).toEqual({ deleted: true, files: 1, folders: 0 })
    expect((await call('DELETE', 'tree')).status).toBe(400)
  })

  it('answers unknown methods with 405', async () => {
    const { status, headers } = await call('PUT', 'tree/Docs')
    expect(status).toBe(405)
    expect(headers.get('allow')).toContain('PATCH')
  })
})

describe('Files API: raw', () => {
  it('uploads to a path, with the chosen conflict rule', async () => {
    const { status, json } = await call('PUT', 'raw/Docs/new/a.txt?conflict=fail', { body: 'hello' })
    expect(status).toBe(201)
    expect(json.data.blob).toBeUndefined()
    expect(deps.uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ folder: '', name: 'Docs/new/a.txt', conflict: 'fail' }),
    )
    expect((await call('PUT', 'raw/a.txt?conflict=maybe', { body: 'x' })).status).toBe(400)
  })

  it('maps storage errors', async () => {
    expect((await call('GET', 'raw/missing.txt')).status).toBe(404)
    vi.mocked(deps.uploadFile).mockRejectedValueOnce(new FilesError(413, 'This file is too large.'))
    expect((await call('PUT', 'raw/big.bin', { body: 'x' })).status).toBe(413)
    vi.mocked(deps.uploadFile).mockRejectedValueOnce(new Error('password=hunter2'))
    const failed = await call('PUT', 'raw/x.bin', { body: 'x' })
    expect(failed.status).toBe(500)
    expect(JSON.stringify(failed.json)).not.toContain('hunter2')
  })
})

describe('Files API: search and stats', () => {
  it('searches inside a folder', async () => {
    await call('GET', 'search?q=report&path=Docs')
    expect(repo.search).toHaveBeenCalledWith('report', 'Docs', 100)
    expect((await call('GET', 'search?q=x&path=..')).status).toBe(400)
  })

  it('counts', async () => {
    expect((await call('GET', 'stats')).json.data).toEqual({ folders: 1, files: 1, bytes: 5 })
  })
})
