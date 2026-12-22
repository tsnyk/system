import { servedAs } from './mime'
import { readBlob } from './storage'
import type { StoredFile } from './types'

/**
 * The single byte range a `Range` header asks for, inclusive. Null means "send everything"
 * (no header, a unit other than bytes, or several ranges); 'unsatisfiable' means 416.
 */
export function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match) return null
  const [, from, to] = match
  if (from === '' && to === '') return null
  let start: number
  let end: number
  if (from === '') {
    // The last N bytes.
    const suffix = Number(to)
    if (suffix === 0) return 'unsatisfiable'
    start = Math.max(0, size - suffix)
    end = size - 1
  } else {
    start = Number(from)
    end = to === '' ? size - 1 : Math.min(Number(to), size - 1)
    if (to !== '' && Number(to) < start) return null
  }
  if (!Number.isSafeInteger(start) || start >= size) return 'unsatisfiable'
  return { start, end }
}

/** `attachment; filename="..."; filename*=UTF-8''...`, safe for any name. */
export function contentDisposition(name: string, inline: boolean): string {
  const fallback = name.replace(/[^\x20-\x7e]|["\\%]/g, '_')
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `${inline ? 'inline' : 'attachment'}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false
  return header.split(',').some((tag) => {
    const value = tag.trim().replace(/^W\//, '')
    return value === '*' || value === etag
  })
}

/**
 * Sends a stored file: Range requests, conditional requests and a safe type. Files that could
 * run code in a browser (HTML, SVG, …) are always downloads, and everything is sandboxed.
 */
export function fileResponse(
  request: Request,
  file: StoredFile,
  {
    download = false,
    cache = 'private, no-cache',
    read = (range) => readBlob(file.blob, range),
  }: {
    download?: boolean
    cache?: string
    /** Where the bytes come from; a stored file's blob by default. */
    read?: (range?: { start: number; end: number }) => ReadableStream
  } = {},
): Response {
  const { type, inline } = servedAs(file.name, file.mime)
  const etag = `"${file.sha256}"`
  const headers: Record<string, string> = {
    'Content-Type': type,
    'Content-Disposition': contentDisposition(file.name, inline && !download),
    'Accept-Ranges': 'bytes',
    ETag: etag,
    'Last-Modified': new Date(file.updatedAt).toUTCString(),
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
  }
  // PDF viewers do not work in a sandbox; PDFs cannot run page scripts anyway.
  if (file.mime !== 'application/pdf') {
    headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox"
  }

  if (etagMatches(request.headers.get('if-none-match'), etag)) {
    return new Response(null, { status: 304, headers })
  }

  // A range is only honoured if the file is still the one the client saw.
  const ifRange = request.headers.get('if-range')
  const range =
    ifRange && ifRange.trim() !== etag ? null : parseRange(request.headers.get('range'), file.size)
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'Content-Range': `bytes */${file.size}` },
    })
  }
  const head = request.method === 'HEAD'
  if (range) {
    return new Response(head ? null : read(range), {
      status: 206,
      headers: {
        ...headers,
        'Content-Range': `bytes ${range.start}-${range.end}/${file.size}`,
        'Content-Length': String(range.end - range.start + 1),
      },
    })
  }
  return new Response(head || file.size === 0 ? null : read(), {
    status: 200,
    headers: { ...headers, 'Content-Length': String(file.size) },
  })
}
