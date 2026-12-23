import { access, constants, stat, writeFile } from 'node:fs/promises'

import { getEnv } from '@/lib/env'

import { statDisk } from './disk'
import { TEXT_PREVIEW_BYTES } from './mime'
import { baseName, parentPath } from './paths'
import { openStoredFile, uploadFile } from './service'
import { FilesError } from './types'

/**
 * Editing text files in place, on the file page. Only files whose whole text the preview shows
 * (at most TEXT_PREVIEW_BYTES, no NUL bytes) can be edited. Every save names the version it was
 * edited from, and is refused if the file changed meanwhile, so nothing is overwritten unseen.
 */
export const EDIT_MAX_BYTES = TEXT_PREVIEW_BYTES

const changed = () =>
  new FilesError(409, 'This file was changed since you opened it. Reload to see the new version.')

function checkText(content: string): Buffer {
  const bytes = Buffer.from(content, 'utf8')
  if (bytes.length > EDIT_MAX_BYTES) {
    throw new FilesError(413, 'This text is too long to save here. Upload the file instead.')
  }
  if (bytes.includes(0)) throw new FilesError(400, 'Text cannot contain NUL characters.')
  return bytes
}

/** A stored file: its version is its SHA-256. Returns the new one. */
export async function saveStoredText(path: string, content: string, version: string) {
  const bytes = checkText(content)
  const current = await openStoredFile(path)
  if (current.sha256 !== version) throw changed()
  const { node } = await uploadFile({
    folder: parentPath(current.path),
    name: baseName(current.path),
    body: (async function* () {
      yield new Uint8Array(bytes)
    })(),
    declaredSize: bytes.length,
    conflict: 'replace',
  })
  return { version: node.sha256 }
}

/** Version of a file of this computer: the time of its last change. */
export const diskVersion = (modifiedAt: string) => String(new Date(modifiedAt).getTime())

/** Whether the system may change this file of this computer. */
export async function diskWritable(absolute: string): Promise<boolean> {
  if (getEnv().EXPLORER_READ_ONLY) return false
  return access(absolute, constants.W_OK).then(
    () => true,
    () => false,
  )
}

/**
 * A file of this computer. Written in place, so it keeps its owner, permissions and links.
 * Secrets stay out of reach: statDisk refuses everything the deny list names.
 */
export async function saveDiskText(path: string, content: string, version: string) {
  const bytes = checkText(content)
  const entry = await statDisk(path)
  if (entry.kind !== 'file') throw new FilesError(404, 'Nothing is at this address.')
  if (!(await diskWritable(entry.absolute))) {
    throw new FilesError(400, 'This file cannot be changed from here.')
  }
  if (diskVersion(entry.modifiedAt) !== version) throw changed()
  await writeFile(entry.absolute, bytes)
  const after = await stat(entry.absolute)
  return { version: String(after.mtime.getTime()) }
}
