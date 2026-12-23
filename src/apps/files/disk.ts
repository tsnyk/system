import { createReadStream } from 'node:fs'
import { access, lstat, readdir, realpath, stat } from 'node:fs/promises'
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
 * Secrets are never shown, not even with hidden files on: see DISK_DENY.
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

/**
 * What Explorer never lists, opens or downloads, whatever the "Hidden files" switch says: a path is
 * refused when any of its segments matches one of these names (case is ignored; `*` is any run of
 * characters, `?` one character). A pattern with a `/` matches that many segments in a row, so
 * `.config/gh` refuses `.config/gh` and everything inside it but not `.config` itself. The same test
 * is applied to the target of a link. EXPLORER_DENY (comma separated) adds more patterns.
 * Postgres data folders (a folder holding PG_VERSION) are refused as well.
 */
export const DISK_DENY: readonly string[] = [
  // Keys, tokens and passwords of tools
  '.ssh',
  '.gnupg',
  '.password-store',
  '.aws',
  '.azure',
  '.kube',
  '.docker', // config.json holds registry tokens
  '.netrc',
  '.pgpass',
  '.git-credentials',
  '.npmrc',
  '.pypirc',
  '.vault-token',
  '.config/gh', // hosts.yml holds the GitHub token
  '.local/share/keyrings',
  // Browser profiles (saved passwords, cookies)
  '.mozilla',
  '.config/google-chrome',
  '.config/chromium',
  // Shell and tool histories (pasted passwords)
  '.bash_history',
  '.zsh_history',
  '.python_history',
  '.psql_history',
  '.mysql_history',
  '.lesshst',
  '.viminfo',
  // Secret files wherever they are
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  'id_rsa*',
  'id_ed25519*',
  'id_ecdsa*',
  '*.p12',
  '*.pfx',
  '*.kdbx',
  'credentials.json',
  'secrets.json',
  'secrets.yaml',
  'secrets.yml',
  '.htpasswd',
  // This system's own settings
  'config.env',
]

/** Names that DISK_DENY would match but that are only examples, so they are shown. */
export const DISK_DENY_EXCEPT: readonly string[] = ['.env.example', '.env.sample', '.env.template']

function globToRegExp(glob: string): RegExp {
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.')
  return new RegExp(`^${source}$`, 'i')
}

let compiled: { extra: string | undefined; deny: RegExp[][]; except: RegExp[] } | null = null

function denyRules() {
  const extra = getEnv().EXPLORER_DENY
  if (!compiled || compiled.extra !== extra) {
    const patterns = [
      ...DISK_DENY,
      ...(extra ?? '')
        .split(',')
        .map((item) => item.trim().replace(/^\/+|\/+$/g, ''))
        .filter(Boolean),
    ]
    compiled = {
      extra,
      deny: patterns.map((pattern) => pattern.split('/').filter(Boolean).map(globToRegExp)),
      except: DISK_DENY_EXCEPT.map(globToRegExp),
    }
  }
  return compiled
}

/** Whether `relative` (a path inside the root, `/` separated) is refused by DISK_DENY or EXPLORER_DENY. */
export function isDiskDenied(relative: string): boolean {
  const segments = relative.split(/[\\/]+/).filter(Boolean)
  if (segments.length === 0) return false
  const { deny, except } = denyRules()
  return deny.some((rule) =>
    segments.some(
      (_, start) =>
        start + rule.length <= segments.length &&
        rule.every((part, offset) => {
          const segment = segments[start + offset]
          return part.test(segment) && !except.some((allowed) => allowed.test(segment))
        }),
    ),
  )
}

const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  )

/** Whether `folder` is a Postgres data folder (one stat). */
const isPostgresData = (folder: string) => exists(path.join(folder, 'PG_VERSION'))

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
  // Secrets: by the address asked for and by where its links lead.
  const real = path.relative(realRoot, absolute).split(path.sep).join('/')
  if (isDiskDenied(clean) || isDiskDenied(real)) throw notFound()
  // Postgres data folders: the target and every folder above it (one stat per level).
  const parts = real ? real.split('/') : []
  for (let depth = 0; depth <= parts.length; depth++) {
    if (await isPostgresData(path.join(realRoot, ...parts.slice(0, depth)))) throw notFound()
  }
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

/**
 * A folder's entries, folders first, then by name. Unreadable entries, links out and secrets
 * (DISK_DENY, Postgres data folders) are left out.
 */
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
    if (isDiskDenied(child)) continue
    try {
      const own = await lstat(path.join(absolute, name))
      if (own.isSymbolicLink()) {
        // Followed only when it stays inside the root.
        const target = await resolveDisk(child).catch(() => null)
        if (!target) continue
        entries.push(entryOf(child, name, await stat(target.absolute), true))
      } else {
        if (own.isDirectory() && (await isPostgresData(path.join(absolute, name)))) continue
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
