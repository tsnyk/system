import { stat } from 'node:fs/promises'

import { NodesRepo } from './db/nodes'
import { getFilesPool } from './db/pool'
import { mimeFor } from './mime'
import { BLOB_NAME, checkName, parsePath } from './paths'
import {
  blobChunks,
  blobPath,
  maxFileBytes,
  newBlobName,
  removeBlob,
  tooLarge,
  writeBlob,
} from './storage'
import { FilesError, type Conflict, type StoredFile } from './types'
import { ZIP_MAX_BYTES, ZIP_MAX_ENTRIES, zipResponseBody } from './zip'

export const filesRepo = new NodesRepo(getFilesPool)

export interface UploadInput {
  /** Folder the file goes into; missing folders are created. */
  folder: string
  /** May contain folders ("2024/beach.jpg"), which are created inside `folder`. */
  name: string
  body: AsyncIterable<Uint8Array>
  /** From the request, if it said; checked again while reading. */
  declaredSize?: number
  conflict: Conflict
}

/** Stores an upload: bytes to disk first, then the path in the database. */
export async function uploadFile(
  input: UploadInput,
): Promise<{ node: StoredFile; created: boolean }> {
  const names = parsePath(`${input.folder}/${input.name}`)
  if (names.length === parsePath(input.folder).length) {
    throw new FilesError(400, 'Give the file a name.')
  }
  const limit = maxFileBytes()
  if (input.declaredSize !== undefined && input.declaredSize > limit) throw tooLarge()

  const name = checkName(names.at(-1)!)
  const folder = names.slice(0, -1).join('/')
  const blob = newBlobName()
  // Listed before the first byte, so bytes of a crashed upload are found and deleted.
  await filesRepo.startUpload(blob)
  try {
    const { size, sha256 } = await writeBlob(blob, input.body, limit)
    // Fewer bytes than announced: the upload broke off, or something in between cut it short.
    if (input.declaredSize !== undefined && size !== input.declaredSize) {
      throw new FilesError(400, 'The upload was interrupted. Please try again.')
    }
    const result = await filesRepo.putFile({
      folder,
      name,
      blob,
      size,
      sha256,
      mime: mimeFor(name),
      conflict: input.conflict,
    })
    void sweepFiles()
    return result
  } catch (error) {
    await filesRepo.discard(blob).catch(() => undefined)
    void sweepFiles()
    throw error
  }
}

/** Deletes and sweeps right away, so the space is free when this returns. */
export async function deletePath(path: string) {
  const result = await filesRepo.delete(path)
  await sweepFiles()
  return result
}

/** A stored file whose bytes are on disk, or a 404. */
export async function openStoredFile(path: string): Promise<StoredFile> {
  const file = await filesRepo.getFile(path)
  if (!file || !BLOB_NAME.test(file.blob)) throw new FilesError(404, 'This file does not exist.')
  try {
    await stat(blobPath(file.blob))
  } catch {
    throw new FilesError(404, 'The bytes of this file are missing on disk.')
  }
  return file
}

let sweeping: Promise<void> | null = null

/** Deletes bytes no file uses any more. What fails stays listed and is tried again next time. */
export function sweepFiles(): Promise<void> {
  sweeping ??= (async () => {
    try {
      for (const blob of await filesRepo.discarded()) {
        if (!BLOB_NAME.test(blob)) continue
        await removeBlob(blob)
        await filesRepo.forget(blob)
      }
    } catch (error) {
      console.error(
        JSON.stringify({ level: 'error', msg: 'files_cleanup_failed', err: String(error) }),
      )
    } finally {
      sweeping = null
    }
  })()
  return sweeping
}

/** A folder ("" for everything) as a zip archive, streamed. */
export async function zipFolder(path: string): Promise<{ name: string; body: ReadableStream }> {
  const folder = path === '' ? null : await filesRepo.get(path)
  if (path !== '' && folder?.kind !== 'folder')
    throw new FilesError(404, 'This folder does not exist.')
  const nodes = await filesRepo.descendants(path)
  const bytes = nodes.reduce((sum, node) => sum + (node.size ?? 0), 0)
  if (bytes > ZIP_MAX_BYTES || nodes.length > ZIP_MAX_ENTRIES) {
    throw new FilesError(
      413,
      'This folder is too large to download as one zip. Download its folders one by one.',
    )
  }
  const prefix = path === '' ? 0 : path.length + 1
  const entries = nodes.map((node) => ({
    name: node.path.slice(prefix),
    modified: new Date(node.updatedAt),
    open:
      node.kind === 'file' && node.blob && BLOB_NAME.test(node.blob)
        ? () => blobChunks(node.blob!)
        : undefined,
  }))
  return { name: `${folder?.name ?? 'Files'}.zip`, body: zipResponseBody(entries) }
}
