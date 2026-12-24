import { z } from 'zod'

import {
  buildImmichUrl,
  errorForException,
  errorForStatus,
  immich,
  immichConfig,
  immichError,
  isUuid,
  type ImmichResult,
} from '../client'
import { UPLOAD_PART_BYTES } from '../href'
import type { UploadResult } from '../types'

/**
 * Server only. Files in several parts (Immich's resumable uploads), and downloads of many photos
 * as one ZIP file.
 */

const uuid = z.string().refine(isUuid)

/* ------------------------------------------ uploads ------------------------------------------ */

const SHA1 = /^[A-Za-z0-9+/]{27}=$/

const checkSchema = z.object({
  assets: z
    .array(z.object({ id: z.string().min(1).max(100), checksum: z.string().regex(SHA1) }))
    .min(1)
    .max(1000),
})

export interface UploadCheck {
  results: {
    id: string
    action: 'accept' | 'reject'
    reason?: 'duplicate' | 'unsupported-format'
    assetId?: string
    isTrashed?: boolean
  }[]
}

/** Which of these files Immich already has, by their checksum. Null when the input is not valid. */
export function checkUpload(input: unknown): Promise<ImmichResult<UploadCheck>> | null {
  const parsed = checkSchema.safeParse(input)
  return parsed.success
    ? immich<UploadCheck>('/assets/bulk-upload-check', { method: 'POST', body: parsed.data })
    : null
}

const startSchema = z.object({
  name: z.string().trim().min(1).max(255),
  /** Milliseconds, as File.lastModified. */
  modified: z.number().int().min(0).max(8.64e15),
  size: z.number().int().positive(),
  checksum: z.string().regex(SHA1),
})

/** Parts of an HTTP dictionary value: plain letters, or RFC 9651 "display strings" for the rest. */
export function headerText(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return `"${value.replace(/[\\"]/g, '\\$&')}"`
  const bytes = [...new TextEncoder().encode(value)]
  const encoded = bytes.map((byte) =>
    byte < 0x20 || byte > 0x7e || byte === 0x25 || byte === 0x22
      ? `%${byte.toString(16).padStart(2, '0')}`
      : String.fromCharCode(byte),
  )
  return `%"${encoded.join('')}"`
}

/** Announces a file. The answer is the id its parts are sent to, or the file is already there. */
export async function startUpload(
  input: unknown,
): Promise<ImmichResult<{ id: string; offset: number } | UploadResult> | null> {
  const parsed = startSchema.safeParse(input)
  if (!parsed.success) return null
  const { name, modified, size, checksum } = parsed.data
  const date = new Date(modified || Date.now()).toISOString()
  const answer = await send('/uploads', 'POST', {
    'x-immich-asset-data': `original-file-name=${headerText(name)}, file-created-at="${date}", file-modified-at="${date}"`,
    'repr-digest': `sha=:${checksum}:`,
    'upload-length': String(size),
    'upload-complete': '?0',
    'content-type': 'application/octet-stream',
  })
  if (!answer.ok) return answer
  const { response, body } = answer.data
  if (response.status === 200 && body) return { ok: true, data: body }
  const id = response.headers.get('location')?.split('/').pop()
  return isUuid(id)
    ? { ok: true, data: { id, offset: 0 } }
    : { ok: false, error: immichError('bad-answer') }
}

/** Passes on one part. `last` completes the file, and Immich answers with the new photo. */
export async function sendPart(
  id: string,
  params: URLSearchParams,
  request: Request,
): Promise<ImmichResult<UploadResult | { offset: number }> | null> {
  const offset = Number(params.get('offset') ?? '')
  const length = Number(request.headers.get('content-length') ?? '')
  if (!isUuid(id) || !Number.isSafeInteger(offset) || offset < 0 || !request.body) return null
  if (!(length > 0) || length > UPLOAD_PART_BYTES) return null
  const answer = await send(
    `/uploads/${id}`,
    'PATCH',
    {
      'content-type': 'application/partial-upload',
      'content-length': String(length),
      'upload-offset': String(offset),
      'upload-complete': params.get('last') === '1' ? '?1' : '?0',
    },
    request.body,
  )
  if (!answer.ok) return answer
  return { ok: true, data: answer.data.body ?? { offset: offset + length } }
}

/** How much of a file has arrived, to go on after a broken connection. */
export async function uploadState(id: string): Promise<ImmichResult<{ offset: number }> | null> {
  if (!isUuid(id)) return null
  const answer = await send(`/uploads/${id}`, 'GET', {})
  if (!answer.ok) return answer
  const offset = Number(answer.data.response.headers.get('upload-offset'))
  return Number.isSafeInteger(offset)
    ? { ok: true, data: { offset } }
    : { ok: false, error: immichError('bad-answer') }
}

export const cancelUpload = (id: string) =>
  isUuid(id) ? immich<void>(`/uploads/${id}`, { method: 'DELETE' }) : null

/** Like `immich`, for the calls whose answer is partly in the headers. */
async function send(
  path: string,
  method: 'GET' | 'POST' | 'PATCH',
  headers: Record<string, string>,
  body?: ReadableStream<Uint8Array>,
): Promise<ImmichResult<{ response: Response; body: UploadResult | null }>> {
  const config = immichConfig()
  if (!config) return { ok: false, error: immichError('not-configured') }
  try {
    const response = await fetch(buildImmichUrl(config.url, path), {
      method,
      headers: { ...headers, 'x-api-key': config.apiKey },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10 * 60_000),
      ...(body ? { body, duplex: 'half' } : {}),
    } as RequestInit)
    const json = (await response.json().catch(() => null)) as unknown
    if (!response.ok) return { ok: false, error: errorForStatus(response.status, json) }
    const result = json && typeof json === 'object' && 'status' in json ? json : null
    return { ok: true, data: { response, body: result as UploadResult | null } }
  } catch (error) {
    return { ok: false, error: errorForException(error) }
  }
}

/* ----------------------------------------- downloads ----------------------------------------- */

const wantedSchema = z.union([
  z.strictObject({ assetIds: z.array(uuid).min(1).max(10_000) }),
  z.strictObject({ albumId: uuid }),
])

export interface DownloadPlan {
  totalSize: number
  archives: { size: number; assetIds: string[] }[]
}

/** Splits the wanted photos into ZIP files of the size chosen in the account settings. */
export async function planDownload(input: unknown): Promise<ImmichResult<DownloadPlan> | null> {
  const parsed = wantedSchema.safeParse(input)
  if (!parsed.success) return null
  const preferences = await immich<{ download: { archiveSize: number } }>('/users/me/preferences')
  return immich<DownloadPlan>('/download/info', {
    method: 'POST',
    body: {
      ...parsed.data,
      ...(preferences.ok ? { archiveSize: preferences.data.download.archiveSize } : {}),
    },
  })
}

/** Streams one ZIP file. The names inside come from Immich; ours only names the ZIP. */
export async function downloadArchive(form: FormData | null): Promise<Response> {
  const config = immichConfig()
  const ids = z
    .array(uuid)
    .min(1)
    .max(10_000)
    .safeParse(String(form?.get('ids') ?? '').split(','))
  if (!config || !ids.success) return new Response('Nothing to download.', { status: 400 })
  const name =
    String(form?.get('name') ?? '')
      .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
      .trim()
      .slice(0, 100) || 'Photos'
  try {
    const upstream = await fetch(buildImmichUrl(config.url, '/download/archive'), {
      method: 'POST',
      headers: { 'x-api-key': config.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ assetIds: ids.data, edited: true }),
      cache: 'no-store',
      redirect: 'error',
    })
    if (!upstream.ok) {
      await upstream.body?.cancel()
      return new Response('Immich could not make the ZIP file.', { status: 502 })
    }
    return new Response(upstream.body, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.zip`)}`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return new Response('Immich could not be reached.', { status: 502 })
  }
}
