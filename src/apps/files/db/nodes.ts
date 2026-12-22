import type { Pool, PoolClient } from 'pg'

import { baseName, isWithin, joinPath, parentPath, uniqueName } from '../paths'
import { FilesError, type Conflict, type FileNode, type StoredFile } from '../types'

interface NodeRow {
  id: string
  parent_id: string | null
  name: string
  path: string
  kind: 'folder' | 'file'
  blob: string | null
  size: string | null
  mime: string | null
  sha256: string | null
  child_count: string | null
  created_at: Date
  updated_at: Date
}

const COLUMNS = `n.id, n.parent_id, n.name, n.path, n.kind, n.blob, n.size, n.mime, n.sha256,
  n.created_at, n.updated_at,
  CASE WHEN n.kind = 'folder'
    THEN (SELECT count(*) FROM files.nodes c WHERE c.parent_id = n.id) END AS child_count`

/** Folders first, then by name in natural order. */
const ORDER = `(n.kind = 'file'), n.name COLLATE files.natural_order, n.name`

function toNode(row: NodeRow): FileNode {
  return {
    path: row.path,
    name: row.name,
    kind: row.kind,
    size: row.size === null ? null : Number(row.size),
    mime: row.mime,
    sha256: row.sha256,
    childCount: row.child_count === null ? null : Number(row.child_count),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  }
}

function toStored(row: NodeRow): StoredFile {
  return { ...(toNode(row) as StoredFile), blob: row.blob! }
}

/** Escapes LIKE wildcards, for `LIKE $1 ESCAPE '\'`. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`)

const notFound = (what = 'folder or file') => new FilesError(404, `This ${what} does not exist.`)

export interface PutFileInput {
  /** Folder it goes into; missing folders are created. */
  folder: string
  name: string
  blob: string
  size: number
  mime: string
  sha256: string
  conflict: Conflict
}

export interface Stats {
  folders: number
  files: number
  bytes: number
}

/**
 * Folders and files of the Files app (schema `files`). Paths given here must already be
 * normalized (see `parsePath`). Changes run in transactions, so a path never points at half
 * of a move.
 */
export class NodesRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await (await this.getPool()).connect()
    try {
      await client.query('BEGIN')
      const result = await work(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  private async row(db: Pool | PoolClient, path: string, lock = false): Promise<NodeRow | null> {
    const { rows } = await db.query<NodeRow>(
      `SELECT ${COLUMNS} FROM files.nodes n WHERE n.path = $1${lock ? ' FOR UPDATE OF n' : ''}`,
      [path],
    )
    return rows[0] ?? null
  }

  async get(path: string): Promise<FileNode | null> {
    if (path === '') return null
    const row = await this.row(await this.getPool(), path)
    return row && toNode(row)
  }

  async getFile(path: string): Promise<StoredFile | null> {
    if (path === '') return null
    const row = await this.row(await this.getPool(), path)
    return row?.kind === 'file' ? toStored(row) : null
  }

  /** What is directly inside a folder ("" is the root). Null if there is no such folder. */
  async list(folder: string): Promise<FileNode[] | null> {
    const pool = await this.getPool()
    if (folder === '') {
      const { rows } = await pool.query<NodeRow>(
        `SELECT ${COLUMNS} FROM files.nodes n WHERE n.parent_id IS NULL ORDER BY ${ORDER}`,
      )
      return rows.map(toNode)
    }
    const parent = await this.row(pool, folder)
    if (parent?.kind !== 'folder') return null
    const { rows } = await pool.query<NodeRow>(
      `SELECT ${COLUMNS} FROM files.nodes n WHERE n.parent_id = $1 ORDER BY ${ORDER}`,
      [parent.id],
    )
    return rows.map(toNode)
  }

  /** Everything inside a folder, at any depth, in path order (for downloads as zip). */
  async descendants(folder: string): Promise<(FileNode & { blob: string | null })[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<NodeRow>(
      `SELECT ${COLUMNS} FROM files.nodes n
       WHERE $1::text = '' OR n.path LIKE $2 ESCAPE '\\'
       ORDER BY n.path`,
      [folder, `${escapeLike(folder)}/%`],
    )
    return rows.map((row) => ({ ...toNode(row), blob: row.blob }))
  }

  /** The path of every folder, in natural order. */
  async folders(): Promise<string[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ path: string }>(
      `SELECT path FROM files.nodes WHERE kind = 'folder' ORDER BY path COLLATE files.natural_order LIMIT 5000`,
    )
    return rows.map((row) => row.path)
  }

  /** Names matching every word of `query`, inside `folder` at any depth. */
  async search(query: string, folder: string, limit = 200): Promise<FileNode[]> {
    const words = query.split(/\s+/).filter(Boolean).slice(0, 8)
    if (words.length === 0) return []
    const pool = await this.getPool()
    const params: unknown[] = [folder, `${escapeLike(folder)}/%`, limit]
    const conditions = words.map((word) => {
      params.push(`%${escapeLike(word)}%`)
      return `n.name ILIKE $${params.length} ESCAPE '\\'`
    })
    const { rows } = await pool.query<NodeRow>(
      `SELECT ${COLUMNS} FROM files.nodes n
       WHERE ($1::text = '' OR n.path LIKE $2 ESCAPE '\\') AND ${conditions.join(' AND ')}
       ORDER BY ${ORDER}, n.path
       LIMIT $3`,
      params,
    )
    return rows.map(toNode)
  }

  async stats(): Promise<Stats> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ folders: string; files: string; bytes: string }>(
      `SELECT count(*) FILTER (WHERE kind = 'folder') AS folders,
              count(*) FILTER (WHERE kind = 'file') AS files,
              coalesce(sum(size), 0) AS bytes
       FROM files.nodes`,
    )
    return {
      folders: Number(rows[0].folders),
      files: Number(rows[0].files),
      bytes: Number(rows[0].bytes),
    }
  }

  /** The folder at `path` and every missing folder above it (like `mkdir -p`). Returns its id. */
  private async ensureFolder(client: PoolClient, path: string): Promise<string | null> {
    let parentId: string | null = null
    let current = ''
    for (const name of path === '' ? [] : path.split('/')) {
      current = joinPath(current, name)
      await client.query(
        `INSERT INTO files.nodes (parent_id, name, path, kind) VALUES ($1, $2, $3, 'folder')
         ON CONFLICT (path) DO NOTHING`,
        [parentId, name, current],
      )
      const row = await this.row(client, current)
      if (!row) throw notFound('folder')
      if (row.kind !== 'folder') {
        throw new FilesError(409, `“${current}” is a file, so nothing can be put inside it.`)
      }
      parentId = row.id
    }
    return parentId
  }

  private async siblingNames(client: PoolClient, parentId: string | null): Promise<string[]> {
    const { rows } = await client.query<{ name: string }>(
      parentId === null
        ? 'SELECT name FROM files.nodes WHERE parent_id IS NULL'
        : 'SELECT name FROM files.nodes WHERE parent_id = $1',
      parentId === null ? [] : [parentId],
    )
    return rows.map((row) => row.name)
  }

  /**
   * Creates a folder and any missing folders above it. With `unique`, a taken name gets a number
   * ("Photos (2)"); without it, an existing folder is returned as is.
   */
  async createFolder(parent: string, name: string, { unique = false } = {}): Promise<FileNode> {
    return this.transaction(async (client) => {
      const parentId = await this.ensureFolder(client, parent)
      // Serializes concurrent creations in the same folder, so two never get the same number.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`files:${parent}`])
      const taken = await this.siblingNames(client, parentId)
      const finalName = unique ? uniqueName(name, taken, true) : name
      const path = joinPath(parent, finalName)
      const existing = await this.row(client, path)
      if (existing && existing.kind !== 'folder') {
        throw new FilesError(409, `A file named “${finalName}” is already here.`)
      }
      if (!existing) await this.ensureFolder(client, path)
      return toNode((await this.row(client, path))!)
    })
  }

  /**
   * Records an uploaded file whose bytes are already on disk as `blob`. Returns the node and
   * the blob it replaced, if any, which is now discarded.
   */
  async putFile(input: PutFileInput): Promise<{ node: StoredFile; created: boolean }> {
    return this.transaction(async (client) => {
      const parentId = await this.ensureFolder(client, input.folder)
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`files:${input.folder}`])
      let name = input.name
      let existing = await this.row(client, joinPath(input.folder, name), true)
      if (existing?.kind === 'folder' && input.conflict !== 'rename') {
        throw new FilesError(409, `A folder named “${name}” is already here.`)
      }
      if (existing && input.conflict === 'fail') {
        throw new FilesError(409, `A file named “${name}” is already here.`)
      }
      if (existing && input.conflict === 'rename') {
        name = uniqueName(name, await this.siblingNames(client, parentId))
        existing = null
      }
      const path = joinPath(input.folder, name)
      if (existing) {
        await client.query(
          `INSERT INTO files.discarded (blob) VALUES ($1) ON CONFLICT (blob) DO UPDATE SET uploading = false`,
          [existing.blob],
        )
        await client.query(
          `UPDATE files.nodes SET blob = $2, size = $3, mime = $4, sha256 = $5, updated_at = now()
           WHERE id = $1`,
          [existing.id, input.blob, input.size, input.mime, input.sha256],
        )
      } else {
        await client.query(
          `INSERT INTO files.nodes (parent_id, name, path, kind, blob, size, mime, sha256)
           VALUES ($1, $2, $3, 'file', $4, $5, $6, $7)`,
          [parentId, name, path, input.blob, input.size, input.mime, input.sha256],
        )
      }
      // The upload is now in use.
      await client.query('DELETE FROM files.discarded WHERE blob = $1', [input.blob])
      return { node: toStored((await this.row(client, path))!), created: !existing }
    })
  }

  /**
   * Moves and/or renames a folder or file. `folder` is where it goes ("" is the root), `name`
   * its new name; either defaults to what it is now.
   */
  async move(path: string, to: { folder?: string; name?: string }): Promise<FileNode> {
    if (path === '') throw new FilesError(400, 'The top folder cannot be moved or renamed.')
    return this.transaction(async (client) => {
      const node = await this.row(client, path, true)
      if (!node) throw notFound()
      const folder = to.folder ?? parentPath(path)
      const name = to.name ?? baseName(path)
      const target = joinPath(folder, name)
      if (target === path) return toNode(node)
      if (node.kind === 'folder' && isWithin(folder, path)) {
        throw new FilesError(400, 'A folder cannot be moved into itself.')
      }
      let parentId: string | null = null
      if (folder !== '') {
        const parent = await this.row(client, folder)
        if (!parent) throw notFound('folder')
        if (parent.kind !== 'folder') throw new FilesError(409, `“${folder}” is a file.`)
        parentId = parent.id
      }
      const taken = await this.row(client, target)
      if (taken && taken.id !== node.id) {
        throw new FilesError(409, `Something named “${name}” is already there.`)
      }
      await client.query(
        `UPDATE files.nodes SET parent_id = $2, name = $3, path = $4, updated_at = now() WHERE id = $1`,
        [node.id, parentId, name, target],
      )
      if (node.kind === 'folder') {
        await client.query(
          `UPDATE files.nodes SET path = $2::text || substr(path, char_length($3::text) + 1)
           WHERE path LIKE $1 ESCAPE '\\'`,
          [`${escapeLike(path)}/%`, target, path],
        )
      }
      return toNode((await this.row(client, target))!)
    })
  }

  /** Deletes a file, or a folder with everything in it. Their bytes are discarded. */
  async delete(path: string): Promise<{ files: number; folders: number }> {
    if (path === '') throw new FilesError(400, 'The top folder cannot be deleted.')
    return this.transaction(async (client) => {
      const node = await this.row(client, path, true)
      if (!node) throw notFound()
      const { rows } = await client.query<{ kind: 'folder' | 'file'; blob: string | null }>(
        `SELECT kind, blob FROM files.nodes WHERE path = $1 OR path LIKE $2 ESCAPE '\\'`,
        [path, `${escapeLike(path)}/%`],
      )
      const blobs = rows.flatMap((row) => (row.blob ? [row.blob] : []))
      if (blobs.length > 0) {
        await client.query(
          `INSERT INTO files.discarded (blob) SELECT unnest($1::text[])
           ON CONFLICT (blob) DO UPDATE SET uploading = false`,
          [blobs],
        )
      }
      await client.query('DELETE FROM files.nodes WHERE id = $1', [node.id])
      return { files: blobs.length, folders: rows.length - blobs.length }
    })
  }

  /** Marks a blob as being uploaded, before its first byte is written. */
  async startUpload(blob: string): Promise<void> {
    const pool = await this.getPool()
    await pool.query('INSERT INTO files.discarded (blob, uploading) VALUES ($1, true)', [blob])
  }

  async discard(blob: string): Promise<void> {
    const pool = await this.getPool()
    await pool.query(
      `INSERT INTO files.discarded (blob) VALUES ($1) ON CONFLICT (blob) DO UPDATE SET uploading = false`,
      [blob],
    )
  }

  /** Blobs that may be deleted from disk: discarded ones, and uploads abandoned a day ago. */
  async discarded(): Promise<string[]> {
    const pool = await this.getPool()
    const { rows } = await pool.query<{ blob: string }>(
      `SELECT blob FROM files.discarded
       WHERE (NOT uploading OR created_at < now() - interval '1 day')
         AND NOT EXISTS (SELECT 1 FROM files.nodes n WHERE n.blob = files.discarded.blob)
       ORDER BY created_at LIMIT 1000`,
    )
    return rows.map((row) => row.blob)
  }

  async forget(blob: string): Promise<void> {
    const pool = await this.getPool()
    await pool.query('DELETE FROM files.discarded WHERE blob = $1', [blob])
  }
}
