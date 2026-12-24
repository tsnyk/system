import type { SystemBackground } from './background'
import { removeBackgroundFiles, statBackground } from './background-files'
import { getSystemPool } from './db'

/** Server only. Every background that was saved once, so it can be used again. */

const COLUMNS = 'image, small, video, dim, blur, x, y'

/** Newest first. */
export async function getBackgroundLibrary(): Promise<SystemBackground[]> {
  const pool = await getSystemPool()
  const { rows } = await pool.query<SystemBackground>(
    `SELECT ${COLUMNS} FROM system.backgrounds ORDER BY added_at DESC, image`,
  )
  return rows
}

/** The same for the page: without those whose files are gone. Never fails. */
export async function getUsableBackgrounds(): Promise<SystemBackground[]> {
  try {
    const all = await getBackgroundLibrary()
    const there = await Promise.all(all.map(({ image }) => statBackground(image)))
    return all.filter((_, index) => there[index] !== null)
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'error', msg: 'background_library_failed', err: String(error) }),
    )
    return []
  }
}

/** Adds it, or remembers the look it has now. */
export async function rememberBackground(background: SystemBackground): Promise<void> {
  const { image, small, video, dim, blur, x, y } = background
  const pool = await getSystemPool()
  await pool.query(
    `INSERT INTO system.backgrounds (${COLUMNS}) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (image) DO UPDATE SET dim = $4, blur = $5, x = $6, y = $7`,
    [image, small, video, dim, blur, x, y],
  )
}

/** Deletes one with its files. False: a device shows it. One that is already gone is fine. */
export async function deleteBackground(image: string): Promise<boolean> {
  const pool = await getSystemPool()
  const used = await pool.query(
    `SELECT 1 FROM system.branding
     WHERE background_image = $1 OR background_phone #>> '{background,image}' = $1`,
    [image],
  )
  if (used.rowCount) return false
  const { rows } = await pool.query<SystemBackground>(
    `DELETE FROM system.backgrounds WHERE image = $1 RETURNING ${COLUMNS}`,
    [image],
  )
  if (rows[0]) await removeBackgroundFiles(rows[0])
  return true
}
