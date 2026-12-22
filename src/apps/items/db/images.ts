import type { Pool, PoolClient } from 'pg'

import type { ItemImage } from '../types'

/** The message is meant for the user. */
export class ImageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImageError'
  }
}

/** Records which uploaded files exist and which item uses them. */
export class ImagesRepo {
  constructor(private readonly getPool: () => Promise<Pool>) {}

  async add({ file, width, height }: ItemImage): Promise<void> {
    const pool = await this.getPool()
    await pool.query('INSERT INTO items.images (file, width, height) VALUES ($1, $2, $3)', [
      file,
      width,
      height,
    ])
  }

  async discard(file: string): Promise<void> {
    const pool = await this.getPool()
    await pool.query(
      'UPDATE items.images SET discarded = true WHERE file = $1 AND item_id IS NULL',
      [file],
    )
  }

  /**
   * Files that can be deleted from disk: removed from their item, or uploaded over a day ago
   * and never used. They are already marked, so no item can start using them meanwhile.
   */
  async discarded(): Promise<string[]> {
    const pool = await this.getPool()
    await pool.query(
      `UPDATE items.images SET discarded = true
       WHERE item_id IS NULL AND NOT discarded AND created_at < now() - interval '1 day'`,
    )
    const { rows } = await pool.query<{ file: string }>(
      'SELECT file FROM items.images WHERE discarded',
    )
    return rows.map((row) => row.file)
  }

  /** Forgets a discarded file after it was deleted from disk. */
  async forget(file: string): Promise<void> {
    const pool = await this.getPool()
    await pool.query('DELETE FROM items.images WHERE file = $1 AND discarded', [file])
  }
}

/** Makes `files` the images of an item, in this order. Runs in the caller's transaction. */
export async function setItemImages(
  client: PoolClient,
  itemId: number,
  files: string[],
): Promise<void> {
  if (new Set(files).size !== files.length) throw new ImageError('A photo was added twice.')
  const { rows } = await client.query<{ itemId: number | null; discarded: boolean }>(
    `SELECT item_id AS "itemId", discarded FROM items.images
     WHERE file = ANY($1::text[]) ORDER BY file FOR UPDATE`,
    [files],
  )
  if (rows.length !== files.length || rows.some((row) => row.discarded)) {
    throw new ImageError('A photo is no longer available. Remove it and add it again.')
  }
  if (rows.some((row) => row.itemId !== null && row.itemId !== itemId)) {
    throw new ImageError('A photo already belongs to another item.')
  }
  await client.query(
    `UPDATE items.images SET item_id = NULL, discarded = true
     WHERE item_id = $1 AND file <> ALL($2::text[])`,
    [itemId, files],
  )
  await client.query(
    `UPDATE items.images SET item_id = $1, position = wanted.position
     FROM unnest($2::text[]) WITH ORDINALITY AS wanted (file, position)
     WHERE images.file = wanted.file`,
    [itemId, files],
  )
}
