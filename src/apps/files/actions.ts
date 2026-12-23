'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { getSession } from '@/auth/session'

import { saveDiskText, saveStoredText } from './edit'
import { checkName, normalizePath, PathError } from './paths'
import { deletePath, filesRepo } from './service'
import { FilesError, type FileNode } from './types'

export type FilesActionResult<T> = { ok: true; data: T } | { ok: false; error: string }

async function filesAction<T>(
  run: () => Promise<T>,
  { revalidate = true } = {},
): Promise<FilesActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const data = await run()
    if (revalidate) revalidatePath('/-/files', 'layout')
    return { ok: true, data }
  } catch (error) {
    if (error instanceof PathError || error instanceof FilesError) {
      return { ok: false, error: error.message }
    }
    if (error instanceof z.ZodError) return { ok: false, error: 'Invalid request.' }
    console.error(
      JSON.stringify({ level: 'error', msg: 'files_action_failed', err: String(error) }),
    )
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

// Arguments come from the browser, so they are validated here whatever their declared type.
const text = z.string().max(4096)

/**
 * A new folder inside `parent`. With `unique` (folder uploads), a taken name gets a number
 * ("Photos (2)") so an upload never mixes with what is there.
 */
export async function createFolderAction(
  parent: unknown,
  name: unknown,
  unique?: unknown,
): Promise<FilesActionResult<FileNode>> {
  return filesAction(() =>
    filesRepo.createFolder(normalizePath(text.parse(parent)), checkName(text.parse(name).trim()), {
      unique: unique === true,
    }),
  )
}

/** Empty folders of a dropped folder: relative paths inside `parent`, created like `mkdir -p`. */
export async function createFoldersAction(
  parent: unknown,
  paths: unknown,
): Promise<FilesActionResult<number>> {
  return filesAction(async () => {
    const base = normalizePath(text.parse(parent))
    const list = z.array(text).max(10_000).parse(paths)
    for (const relative of list) {
      const names = normalizePath(relative).split('/').filter(Boolean)
      if (names.length === 0) continue
      await filesRepo.createFolder(
        [base, ...names.slice(0, -1)].filter(Boolean).join('/'),
        names.at(-1)!,
      )
    }
    return list.length
  })
}

export async function renameAction(
  path: unknown,
  name: unknown,
): Promise<FilesActionResult<FileNode>> {
  return filesAction(() =>
    filesRepo.move(normalizePath(text.parse(path)), { name: checkName(text.parse(name).trim()) }),
  )
}

export async function moveAction(
  path: unknown,
  folder: unknown,
): Promise<FilesActionResult<FileNode>> {
  return filesAction(() =>
    filesRepo.move(normalizePath(text.parse(path)), { folder: normalizePath(text.parse(folder)) }),
  )
}

export async function deleteAction(
  paths: unknown,
): Promise<FilesActionResult<{ files: number; folders: number }>> {
  return filesAction(async () => {
    const total = { files: 0, folders: 0 }
    for (const path of z.array(text).min(1).max(1000).parse(paths)) {
      const result = await deletePath(normalizePath(path))
      total.files += result.files
      total.folders += result.folders
    }
    return total
  })
}

/** Every folder, for the "Move to" picker. */
export async function listFoldersAction(): Promise<FilesActionResult<string[]>> {
  return filesAction(() => filesRepo.folders(), { revalidate: false })
}

const editSchema = z.object({
  path: text,
  content: z.string(),
  version: z.string().max(200),
})

/** Saves the editor of a stored file. Returns its new version. */
export async function saveStoredTextAction(input: unknown) {
  return filesAction(async () => {
    const { path, content, version } = editSchema.parse(input)
    return saveStoredText(normalizePath(path), content, version)
  })
}

/** Saves the editor of a file of this computer. Returns its new version. */
export async function saveDiskTextAction(input: unknown) {
  return filesAction(async () => {
    const { path, content, version } = editSchema.parse(input)
    return saveDiskText(path, content, version)
  })
}
