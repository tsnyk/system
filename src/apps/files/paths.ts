/**
 * Names and paths of the Files app. A path is the names of the folders down to a node, joined
 * with "/", without a leading or trailing slash; the root folder is the empty path "".
 *
 * Paths only ever address rows in the database. Bytes on disk are stored under random names
 * (`BLOB_NAME`), so no user-supplied name or path is ever joined onto a directory.
 */

import type { Crumb } from '@/components/shell/crumbs'

export const MAX_NAME_BYTES = 255
export const MAX_DEPTH = 32
export const MAX_PATH_LENGTH = 4096

export class PathError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PathError'
  }
}

/** Why `name` cannot name a file or folder, or null if it can. */
export function nameProblem(name: string): string | null {
  if (name.trim() === '') return 'A name cannot be empty.'
  if (name === '.' || name === '..') return 'A name cannot be "." or "..".'
  if (/[/\\]/.test(name)) return 'A name cannot contain "/" or "\\".'
  // Control characters, including NUL, and the Unicode line and paragraph separators.
  if (/[\u0000-\u001f\u007f\u2028\u2029]/.test(name))
    return 'A name cannot contain control characters.'
  if (new TextEncoder().encode(name).length > MAX_NAME_BYTES) {
    return `A name can be at most ${MAX_NAME_BYTES} bytes long.`
  }
  return null
}

/** The name, in Unicode normal form C. Throws `PathError` if it is not a valid name. */
export function checkName(name: string): string {
  const normalized = name.normalize('NFC')
  const problem = nameProblem(normalized)
  if (problem) throw new PathError(problem)
  return normalized
}

/**
 * The names in a path such as "Photos/2024/beach.jpg". Leading, trailing and repeated slashes are
 * ignored; "." and "..", backslashes and control characters are refused, never resolved.
 */
export function parsePath(path: string): string[] {
  if (path.length > MAX_PATH_LENGTH) throw new PathError('This path is too long.')
  const names = path.split('/').filter((name) => name !== '')
  if (names.length > MAX_DEPTH) {
    throw new PathError(`Folders can be nested at most ${MAX_DEPTH} deep.`)
  }
  return names.map(checkName)
}

/** The path in canonical form: "/a//b/" becomes "a/b". */
export const normalizePath = (path: string) => parsePath(path).join('/')

/**
 * Path segments of a URL, as Next.js or `URL.pathname` give them, still percent-encoded.
 * An encoded "/" ("%2F") inside a segment is refused, like any other invalid name.
 */
export function pathFromSegments(segments: string[]): string {
  const names = segments.map((segment) => {
    try {
      return decodeURIComponent(segment)
    } catch {
      throw new PathError('This path is not encoded correctly.')
    }
  })
  return parsePath(
    names
      .filter((name) => name !== '')
      .map(checkName)
      .join('/'),
  ).join('/')
}

export const joinPath = (...parts: string[]) => parts.filter((part) => part !== '').join('/')

export function parentPath(path: string): string {
  const index = path.lastIndexOf('/')
  return index === -1 ? '' : path.slice(0, index)
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

/** Whether `path` is `folder` itself or inside it. */
export function isWithin(path: string, folder: string): boolean {
  return folder === '' || path === folder || path.startsWith(`${folder}/`)
}

/** "report.pdf" → "report (2).pdf", "Photos" → "Photos (2)": the first name not in `taken`. */
export function uniqueName(name: string, taken: Iterable<string>, isFolder = false): string {
  const used = new Set(taken)
  if (!used.has(name)) return name
  const dot = isFolder ? -1 : name.lastIndexOf('.')
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${extension}`
    if (!used.has(candidate)) return candidate
  }
}

/** On-disk names of stored files: random UUIDs, never derived from user input. */
export const BLOB_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Address of a folder or file page in our own UI. */
export function browseHref(path: string, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({ ...(path ? { path } : {}), ...extra })
  const query = params.toString()
  return query ? `/-/files?${query}` : '/-/files'
}

export const viewHref = (path: string) => `/-/files/view?${new URLSearchParams({ path })}`

/** The file's bytes for our own pages (session); API clients use /-/files/api/v1/raw/<path>. */
export function rawHref(path: string, download = false): string {
  return `/-/files/raw?${new URLSearchParams({ path, ...(download ? { download: '1' } : {}) })}`
}

export const zipHref = (path: string) => `/-/files/zip?${new URLSearchParams({ path })}`

/** The API address of a path: every name percent-encoded on its own. */
export function apiPath(kind: 'raw' | 'tree' | 'zip', path: string): string {
  const encoded = path.split('/').filter(Boolean).map(encodeURIComponent).join('/')
  return `/-/files/api/v1/${kind}${encoded ? `/${encoded}` : ''}`
}

/** Explorer's addresses: the folder of this machine (read only). */
export const DISK_PATH = '/-/files/disk'

export function diskBrowseHref(path: string, { hidden = false } = {}): string {
  const params = new URLSearchParams({
    ...(path ? { path } : {}),
    ...(hidden ? { hidden: '1' } : {}),
  })
  return params.size ? `${DISK_PATH}?${params}` : DISK_PATH
}

export const diskViewHref = (path: string) => `${DISK_PATH}/view?${new URLSearchParams({ path })}`

export function diskRawHref(path: string, download = false): string {
  return `${DISK_PATH}/raw?${new URLSearchParams({ path, ...(download ? { download: '1' } : {}) })}`
}

/**
 * Header breadcrumbs below "Files" (or "Home folder" for this computer): one per folder down to
 * `path`, each opening that folder, then the file itself when `file` is set.
 */
export function pathCrumbs(
  path: string,
  { disk = false, file = false, hidden = false } = {},
): Crumb[] {
  const names = path.split('/').filter(Boolean)
  return names.map((label, i) => {
    const at = names.slice(0, i + 1).join('/')
    const last = file && i === names.length - 1
    const href = disk
      ? last
        ? diskViewHref(at)
        : diskBrowseHref(at, { hidden })
      : last
        ? viewHref(at)
        : browseHref(at)
    return { label, href }
  })
}
