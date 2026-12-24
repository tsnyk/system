import { isTrustedRequestOrigin } from '@/auth/origin'
import { getSession } from '@/auth/session'
import { getEnv } from '@/lib/env'

import { getQueues } from './admin'
import {
  immich,
  immichError,
  immichStream,
  isUuid,
  type ImmichError,
  type ImmichResult,
} from '../client'
import { MAX_UPLOAD_BYTES } from '../href'
import { getMarkers, markerQuery, photosById } from './map'
import { getMemories } from './memories'
import { mediaTarget, searchRequest, timelineQuery } from '../query'
import { readData } from './reads'
import { getAlbumsOf, getAsset } from './service'
import {
  cancelUpload,
  checkUpload,
  downloadArchive,
  planDownload,
  sendPart,
  startUpload,
  uploadState,
} from './transfers'
import type { SearchPage, TimeBucket, TimeBucketAssets, UploadResult } from '../types'

/**
 * Handlers of our own /-/immich/media and /-/immich/data routes, for our pages only. They need the
 * Clerk session (the proxy checks it too) and add the Immich key on the server.
 */

async function sessionProblem(): Promise<Response | null> {
  const session = await getSession()
  if (session.status === 'ok') return null
  return json({ error: 'Sign in first.' }, session.status === 'signed-out' ? 401 : 403)
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

/** Our status for an Immich problem: the page shows `error.message`. */
export function statusFor(error: ImmichError): number {
  switch (error.kind) {
    case 'not-configured':
      return 503
    case 'not-found':
      return 404
    case 'bad-request':
      return 400
    case 'too-large':
      return 413
    case 'forbidden':
      return 403
    case 'timeout':
      return 504
    default:
      return 502
  }
}

function answer<T>(result: ImmichResult<T>): Response {
  return result.ok
    ? json(result.data ?? null)
    : json({ error: result.error }, statusFor(result.error))
}

const badRequest = () => json({ error: immichError('bad-request', 400) }, 400)

export async function mediaGet(request: Request, segments: string[]): Promise<Response> {
  const problem = await sessionProblem()
  if (problem) return new Response(null, { status: problem.status })
  const target = mediaTarget(segments, new URL(request.url).searchParams)
  if (!target) return new Response(null, { status: 404 })
  return immichStream(target.path, request, { query: target.query, download: target.download })
}

export async function dataGet(request: Request, segments: string[]): Promise<Response> {
  const problem = await sessionProblem()
  if (problem) return problem
  const params = new URL(request.url).searchParams
  const read = readData(segments, params)
  if (read) return answer(await read)
  const [what, id, ...rest] = segments
  if (rest.length > 0) return badRequest()

  if (what === 'buckets' && id === undefined) {
    const query = timelineQuery(params)
    if (!query) return badRequest()
    return answer(await immich<TimeBucket[]>('/timeline/buckets', { query }))
  }
  if (what === 'markers' && id === undefined) {
    const query = markerQuery(params)
    return query ? answer(await getMarkers(query)) : badRequest()
  }
  if (what === 'memories' && id === undefined) {
    const memories = await getMemories(params.get('for') ?? '')
    return memories ? answer(memories) : badRequest()
  }
  if (what === 'queues' && id === undefined) return answer(await getQueues())
  if (what === 'bucket' && id === undefined) {
    const query = timelineQuery(params, { bucket: true })
    if (!query) return badRequest()
    return answer(await immich<TimeBucketAssets>('/timeline/bucket', { query }))
  }
  if (what === 'upload-state' && isUuid(id)) {
    const state = await uploadState(id)
    return state ? answer(state) : badRequest()
  }
  if (what === 'asset' && isUuid(id)) {
    const [asset, albums] = await Promise.all([getAsset(id), getAlbumsOf(id)])
    if (!asset.ok) return answer(asset)
    // Albums are extra: a key without album.read still shows the photo.
    return json({ asset: asset.data, albums: albums.ok ? albums.data : [] })
  }
  return json({ error: immichError('not-found', 404) }, 404)
}

export async function dataPost(request: Request, segments: string[]): Promise<Response> {
  const allowedOrigin = new URL(getEnv().PUBLIC_SERVER_URL).origin
  const { headers, method } = request
  if (!isTrustedRequestOrigin({ allowedOrigin, headers, method })) {
    return json({ error: 'Cross-origin request rejected.' }, 403)
  }
  const problem = await sessionProblem()
  if (problem) return problem
  const [what, ...rest] = segments
  if (what === 'upload-part' && rest.length === 1) {
    const sent = await sendPart(rest[0], new URL(request.url).searchParams, request)
    return sent ? answer(sent) : badRequest()
  }
  if (what === 'upload-cancel' && rest.length === 1) {
    const cancelled = await cancelUpload(rest[0])
    return cancelled ? answer(cancelled) : badRequest()
  }
  if (rest.length > 0) return badRequest()

  if (what === 'archive') return downloadArchive(await request.formData().catch(() => null))
  if (what === 'upload-start' || what === 'upload-check' || what === 'download-plan') {
    const body = await request.json().catch(() => null)
    const call = {
      'upload-start': startUpload,
      'upload-check': checkUpload,
      'download-plan': planDownload,
    }[what]
    const result = await call(body)
    return result ? answer<unknown>(result) : badRequest()
  }
  if (what === 'photos') {
    const photos = await photosById(await request.json().catch(() => null))
    return photos ? answer(photos) : badRequest()
  }
  if (what === 'search') {
    const body = await request.json().catch(() => null)
    const call = searchRequest(body)
    if (!call) return badRequest()
    return answer(await immich<SearchPage>(call.path, { method: 'POST', body: call.body }))
  }
  if (what === 'upload') return upload(request)
  return json({ error: immichError('not-found', 404) }, 404)
}

/** One file per request, from the Upload page. */
async function upload(request: Request): Promise<Response> {
  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > MAX_UPLOAD_BYTES + 1024 * 1024)
    return json({ error: immichError('too-large', 413) }, 413)
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File) || file.size === 0) return badRequest()
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: immichError('too-large', 413) }, 413)

  const modified = dateOr(form?.get('lastModified'), file.lastModified)
  const out = new FormData()
  out.set('assetData', file, file.name)
  out.set('filename', file.name)
  out.set('fileCreatedAt', modified)
  out.set('fileModifiedAt', modified)
  return answer(
    await immich<UploadResult>('/assets', { method: 'POST', body: out, timeoutMs: 10 * 60_000 }),
  )
}

function dateOr(value: unknown, fallback: number): string {
  const ms = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : fallback
  const date = new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now())
  return date.toISOString()
}
