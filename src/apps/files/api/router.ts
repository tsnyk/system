import { z } from 'zod'

import { createApiGuard } from '@/lib/api/guard'
import { ApiError, errorResponse, jsonResponse } from '@/lib/api/http'
import type { ApiKeyScope } from '@/lib/api/keys'
import { readBody, requireWrite } from '@/lib/api/router'

import { apiPath, checkName, normalizePath, PathError, pathFromSegments } from '../paths'
import { fileResponse } from '../serve'
import { streamChunks } from '../storage'
import type { deletePath, filesRepo, openStoredFile, uploadFile, zipFolder } from '../service'
import { FilesError, type Conflict, type FileNode } from '../types'

export interface FilesApiDeps {
  repo: Pick<typeof filesRepo, 'get' | 'list' | 'search' | 'stats' | 'createFolder' | 'move'>
  uploadFile: typeof uploadFile
  deletePath: typeof deletePath
  openStoredFile: typeof openStoredFile
  zipFolder: typeof zipFolder
}

const BASE = '/-/files/api/v1/'

const moveSchema = z
  .strictObject({
    /** New name, in the same folder unless `folder` is given too. */
    name: z.string().optional(),
    /** Folder to move into; "" is the top folder. */
    folder: z.string().optional(),
  })
  .refine((body) => body.name !== undefined || body.folder !== undefined, {
    message: 'Give a new name, a folder to move to, or both',
  })

const conflictSchema = z.enum(['replace', 'rename', 'fail'])

/** A node as the API shows it, with the addresses that reach it. */
function withLinks(node: FileNode) {
  return {
    ...node,
    links:
      node.kind === 'file'
        ? { raw: apiPath('raw', node.path), tree: apiPath('tree', node.path) }
        : { tree: apiPath('tree', node.path), zip: apiPath('zip', node.path) },
  }
}

/**
 * `/-/files/api/v1/…`: see docs/files/README.md. Every request needs the central API key;
 * changes need a write key. Paths after `raw/`, `tree/` and `zip/` address folders and files.
 *
 *   GET    tree/<path>     a folder's contents, or a file's details
 *   POST   tree/<path>     create the folder (and missing ones above it)
 *   PATCH  tree/<path>     rename or move  { "name"?, "folder"? }
 *   DELETE tree/<path>     delete a file, or a folder with everything in it
 *   GET    raw/<path>      a file's bytes (Range requests work)
 *   PUT    raw/<path>      upload a file, creating its folders  ?conflict=replace|rename|fail
 *   GET    zip/<path>      a folder as a zip archive
 *   GET    search?q=&path= names containing every word, inside a folder
 *   GET    stats           numbers of folders, files and bytes
 */
export function createFilesApi(deps: FilesApiDeps) {
  const guard = createApiGuard('files-api')
  const { repo } = deps
  const ok = (request: Request, data: unknown, status = 200) =>
    jsonResponse(request, { data }, { maxAge: 0, cacheable: false, status })

  async function tree(request: Request, scope: ApiKeyScope, path: string): Promise<Response> {
    switch (request.method) {
      case 'GET':
      case 'HEAD': {
        if (path !== '') {
          const node = await repo.get(path)
          if (!node) throw new FilesError(404, 'This folder or file does not exist.')
          if (node.kind === 'file') return ok(request, withLinks(node))
        }
        const children = await repo.list(path)
        if (!children) throw new FilesError(404, 'This folder does not exist.')
        const folder = path === '' ? { path: '', name: '', kind: 'folder' } : await repo.get(path)
        return ok(request, { ...folder, children: children.map(withLinks) })
      }
      case 'POST': {
        requireWrite(scope)
        if (path === '') throw new FilesError(400, 'Give the path of the folder to create.')
        const names = path.split('/')
        const existing = await repo.get(path)
        const folder = await repo.createFolder(names.slice(0, -1).join('/'), names.at(-1)!)
        return ok(request, withLinks(folder), existing ? 200 : 201)
      }
      case 'PATCH': {
        requireWrite(scope)
        const body = await readBody(request, moveSchema)
        const moved = await repo.move(path, {
          name: body.name === undefined ? undefined : checkName(body.name.trim()),
          folder: body.folder === undefined ? undefined : normalizePath(body.folder),
        })
        return ok(request, withLinks(moved))
      }
      case 'DELETE': {
        requireWrite(scope)
        return ok(request, { deleted: true, ...(await deps.deletePath(path)) })
      }
      default:
        throw notAllowed('GET, HEAD, POST, PATCH, DELETE')
    }
  }

  async function raw(request: Request, scope: ApiKeyScope, path: string): Promise<Response> {
    switch (request.method) {
      case 'GET':
      case 'HEAD': {
        const file = await deps.openStoredFile(path)
        const download = new URL(request.url).searchParams.has('download')
        return fileResponse(request, file, { download })
      }
      case 'PUT': {
        requireWrite(scope)
        const params = new URL(request.url).searchParams
        const conflict: Conflict = conflictSchema.parse(params.get('conflict') ?? 'replace')
        const length = request.headers.get('content-length')
        const { node, created } = await deps.uploadFile({
          folder: '',
          name: path,
          body: request.body ? streamChunks(request.body) : emptyBody(),
          declaredSize: length === null ? undefined : Number(length),
          conflict,
        })
        const { blob: _blob, ...visible } = node
        void _blob
        return ok(request, withLinks(visible), created ? 201 : 200)
      }
      default:
        throw notAllowed('GET, HEAD, PUT')
    }
  }

  async function route(request: Request, scope: ApiKeyScope): Promise<Response> {
    const url = new URL(request.url)
    const rest = url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length) : ''
    const [kind = '', ...segments] = rest.split('/')
    const path = () => pathFromSegments(segments)

    if (kind === 'tree') return tree(request, scope, path())
    if (kind === 'raw') return raw(request, scope, path())
    if (kind === 'zip' || kind === 'search' || kind === 'stats') {
      if (request.method !== 'GET' && request.method !== 'HEAD') throw notAllowed('GET, HEAD')
    }
    if (kind === 'zip') {
      const { name, body } = await deps.zipFolder(path())
      return new Response(request.method === 'HEAD' ? null : body, {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    if (kind === 'search' && segments.length === 0) {
      const q = (url.searchParams.get('q') ?? '').slice(0, 200)
      const within = normalizePath(url.searchParams.get('path') ?? '')
      const limit = z.coerce
        .number()
        .int()
        .min(1)
        .max(500)
        .catch(100)
        .parse(url.searchParams.get('limit') ?? 100)
      return ok(request, (await repo.search(q, within, limit)).map(withLinks))
    }
    if (kind === 'stats' && segments.length === 0) return ok(request, await repo.stats())
    throw new ApiError(404, 'NOT_FOUND', 'Unknown endpoint')
  }

  return async function handle(request: Request): Promise<Response> {
    try {
      const scope = guard(request)
      return await route(request, scope)
    } catch (error) {
      return errorResponse(toApiError(error, request))
    }
  }
}

function emptyBody(): AsyncIterable<Uint8Array> {
  return (async function* () {})()
}

const notAllowed = (allow: string) =>
  new ApiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed', undefined, { Allow: allow })

function toApiError(error: unknown, request: Request): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof PathError) return new ApiError(400, 'BAD_REQUEST', error.message)
  if (error instanceof FilesError) {
    const code = (
      { 400: 'BAD_REQUEST', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'BAD_REQUEST' } as const
    )[error.status]
    return new ApiError(error.status, code, error.message)
  }
  if (error instanceof z.ZodError) {
    const details = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }))
    return new ApiError(400, 'BAD_REQUEST', 'Invalid request', details)
  }
  const path = new URL(request.url).pathname
  process.stderr.write(
    `${JSON.stringify({ level: 'error', app: 'files', msg: 'api_failed', path, err: String(error) })}\n`,
  )
  return new ApiError(500, 'INTERNAL_ERROR', 'An unexpected error occurred')
}
