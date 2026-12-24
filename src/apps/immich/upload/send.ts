import { dataUrl, PARTS_FROM_BYTES, UPLOAD_PART_BYTES, uploadUrl } from '../href'
import type { UploadCheck } from '../server/transfers'
import type { UploadResult } from '../types'
import { fileSha1 } from './sha1'

export interface SendResult extends UploadResult {
  /** Immich has it, but in the trash. */
  isTrashed?: boolean
}

export interface SendOptions {
  signal: AbortSignal
  onProgress: (fraction: number) => void
  /** Milliseconds between tries after a broken connection. */
  wait?: (attempt: number) => number
}

/** The connection broke or the server was away: worth another try. */
class Interrupted extends Error {}

const TRIES = 6

/**
 * Sends one file: first asks Immich by checksum whether it has the file already, then sends it at
 * once, or in parts when it is large. Parts go on where they stopped after a broken connection.
 */
export async function sendFile(file: File, options: SendOptions): Promise<SendResult> {
  const { signal, onProgress } = options
  const checksum = await fileSha1(file, signal)
  const check = await call<UploadCheck>(dataUrl('upload-check'), {
    signal,
    json: { assets: [{ id: 'file', checksum }] },
  })
  const [known] = check.results
  if (known?.action === 'reject') {
    if (known.reason === 'duplicate' && known.assetId)
      return { id: known.assetId, status: 'duplicate', isTrashed: known.isTrashed }
    throw new Error('Immich does not take this kind of file.')
  }
  if (file.size >= PARTS_FROM_BYTES) return sendParts(file, checksum, options)

  const form = new FormData()
  form.set('file', file, file.name)
  form.set('lastModified', String(file.lastModified))
  return again(options, () => call<UploadResult>(uploadUrl(), { signal, body: form, onProgress }))
}

async function sendParts(file: File, checksum: string, options: SendOptions): Promise<SendResult> {
  const { signal, onProgress } = options
  const started = await call<{ id: string; offset: number } | UploadResult>(
    dataUrl('upload-start'),
    {
      signal,
      json: { name: file.name, modified: file.lastModified, size: file.size, checksum },
    },
  )
  if ('status' in started) return started
  const { id } = started
  let offset = started.offset
  try {
    for (;;) {
      let broken = false
      const result = await again(options, async () => {
        // After a broken connection only Immich knows how much of the part has arrived.
        if (broken)
          offset = (
            await call<{ offset: number }>(dataUrl(`upload-state/${id}`), { signal, method: 'GET' })
          ).offset
        broken = true
        const end = Math.min(offset + UPLOAD_PART_BYTES, file.size)
        const last = end === file.size
        const from = offset
        const answer = await call<UploadResult | { offset: number }>(
          dataUrl(`upload-part/${id}`, { offset: String(from), last: last ? '1' : undefined }),
          {
            signal,
            body: file.slice(from, end),
            onProgress: (part) => onProgress((from + part * (end - from)) / file.size),
          },
        )
        offset = end
        return answer
      })
      if ('status' in result) return result
      if (offset >= file.size) throw new Error('Immich did not confirm the file.')
    }
  } catch (error) {
    // What has arrived is of no use any more.
    void call(dataUrl(`upload-cancel/${id}`), { json: {} }).catch(() => undefined)
    throw error
  }
}

async function again<T>(options: SendOptions, run: () => Promise<T>): Promise<T> {
  const wait = options.wait ?? ((attempt: number) => 1000 * 2 ** attempt)
  for (let attempt = 0; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      if (!(error instanceof Interrupted) || attempt >= TRIES - 1) throw error
      await pause(wait(attempt), options.signal)
    }
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}

/** Like fetch, which cannot tell how much of a body has been sent. */
function call<T>(
  url: string,
  {
    method = 'POST',
    json,
    body,
    signal,
    onProgress,
  }: {
    method?: string
    json?: unknown
    body?: XMLHttpRequestBodyInit
    signal?: AbortSignal
    onProgress?: (fraction: number) => void
  },
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason)
    const xhr = new XMLHttpRequest()
    const stop = () => xhr.abort()
    xhr.open(method, url)
    xhr.responseType = 'json'
    if (json !== undefined) xhr.setRequestHeader('Content-Type', 'application/json')
    if (onProgress)
      xhr.upload.onprogress = (event) =>
        event.lengthComputable && onProgress(event.loaded / event.total)
    xhr.onload = () => {
      const answer = xhr.response as { error?: { message?: string } } | null
      if (xhr.status >= 200 && xhr.status < 300) return resolve(answer as T)
      const message = answer?.error?.message
      if (xhr.status === 413)
        reject(new Error('Too large for the system or the proxy in front of it.'))
      else if (xhr.status >= 502) reject(new Interrupted(message ?? 'Immich could not be reached.'))
      else reject(new Error(message ?? `Upload failed (${xhr.status}).`))
    }
    xhr.onerror = () => reject(new Interrupted('The connection was lost.'))
    xhr.onabort = () => reject(signal?.reason ?? new DOMException('Stopped', 'AbortError'))
    xhr.onloadend = () => signal?.removeEventListener('abort', stop)
    signal?.addEventListener('abort', stop, { once: true })
    xhr.send(json !== undefined ? JSON.stringify(json) : (body ?? null))
  })
}
