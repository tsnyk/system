import { createReadStream } from 'node:fs'
import { lstat, readdir, realpath, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import { getEnv } from '@/lib/env'

import { mimeFor } from './mime'
import { normalizePath } from './paths'
import { FilesError } from './types'

/**
 * Explorer: one folder of this machine, browsed read only. It is EXPLORER_ROOT, or else the home
 * folder of the user the system runs as; never anything when that user is root. Every address is
 * resolved with its links and must stay inside that folder, so a link cannot lead out of it.
 */

export interface DiskEntry {
  /** Relative to the root, "" for the root itself. */
  path: string
  name: string
  kind: 'folder' | 'file' | 'other'
  size: number | null
  mime: string | null
  modifiedAt: string
  /** A symbolic link (followed only if it stays inside the root). */
  link: boolean
  hidden: boolean
}

/** At most this many entries of one folder are listed. */
export const MAX_ENTRIES = 5000

/** The folder that can be browsed, or null when browsing is off. */
export function diskRoot(): string | null {
  const configured = getEnv().EXPLORER_ROOT
  if (configured) return path.resolve(/* turbopackIgnore: true */ configured)
  if (typeof process.getuid === 'function' && process.getuid() === 0) return null
  const home = os.homedir()
  return home && home !== '/' ? home : null
}

export function diskRootLabel(): string {
  const root = diskRoot()
  return root ? path.basename(root) || root : 'This computer'
}

const notFound = () => new FilesError(404, 'Nothing is at this address.')

/** The absolute path of `relative`, after following links. Throws 404 outside the root. */
export async function resolveDisk(relative: string): Promise<{ absolute: string; path: string }> {
  const root = diskRoot()
  if (!root) throw notFound()
  const clean = normalizePath(relative)
  const realRoot = await realpath(root).catch(() => {
    throw notFound()
  })
  const absolute = await realpath(path.join(realRoot, ...(clean ? clean.split('/') : []))).catch(
    () => {
      throw notFound()
    },
  )
  if (absolute !== realRoot && !absolute.startsWith(realRoot + path.sep)) throw notFound()
  return { absolute, path: clean }
}

function entryOf(
  relative: string,
  name: string,
  info: Awaited<ReturnType<typeof stat>>,
  link: boolean,
): DiskEntry {
  const kind = info.isDirectory() ? 'folder' : info.isFile() ? 'file' : 'other'
  return {
    path: relative,
    name,
    kind,
    size: kind === 'file' ? Number(info.size) : null,
    mime: kind === 'file' ? mimeFor(name) : null,
    modifiedAt: info.mtime.toISOString(),
    link,
    hidden: name.startsWith('.'),
  }
}

export async function statDisk(relative: string): Promise<DiskEntry & { absolute: string }> {
  const { absolute, path: clean } = await resolveDisk(relative)
  const info = await stat(absolute).catch(() => {
    throw notFound()
  })
  const name = clean ? clean.split('/').at(-1)! : diskRootLabel()
  return { ...entryOf(clean, name, info, false), absolute }
}

/** A folder's entries, folders first, then by name. Unreadable entries and links out are left out. */
export async function listDisk(
  relative: string,
  { hidden = false }: { hidden?: boolean } = {},
): Promise<{ entries: DiskEntry[]; truncated: boolean }> {
  const { absolute, path: clean } = await resolveDisk(relative)
  const names = await readdir(absolute).catch(() => {
    throw new FilesError(404, 'This folder cannot be opened.')
  })
  const visible = names.filter((name) => hidden || !name.startsWith('.'))
  const entries: DiskEntry[] = []
  for (const name of visible.slice(0, MAX_ENTRIES)) {
    const child = clean ? `${clean}/${name}` : name
    try {
      const own = await lstat(path.join(absolute, name))
      if (own.isSymbolicLink()) {
        // Followed only when it stays inside the root.
        const target = await resolveDisk(child).catch(() => null)
        if (!target) continue
        entries.push(entryOf(child, name, await stat(target.absolute), true))
      } else {
        entries.push(entryOf(child, name, own, false))
      }
    } catch {
      // Gone or unreadable meanwhile: left out.
    }
  }
  entries.sort(
    (a, b) =>
      Number(b.kind === 'folder') - Number(a.kind === 'folder') ||
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
  )
  return { entries, truncated: visible.length > MAX_ENTRIES }
}

export function readDisk(absolute: string, range?: { start: number; end: number }): ReadableStream {
  return Readable.toWeb(createReadStream(absolute, range ?? {})) as ReadableStream
}
