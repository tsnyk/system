import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { getEnv } from '@/lib/env'

/** Server only. Uploaded slips, as files in SLIPS_DIR. */

const NAME = /^[0-9a-f-]{36}\.webp$/

function pathOf(file: string): string {
  if (!NAME.test(file)) throw new Error('Not the name of a slip')
  return path.join(/* turbopackIgnore: true */ path.resolve(getEnv().SLIPS_DIR), file)
}

export async function savePicture(image: Uint8Array): Promise<string> {
  const file = `${randomUUID()}.webp`
  await mkdir(path.dirname(pathOf(file)), { recursive: true })
  await writeFile(pathOf(file), image, { mode: 0o600 })
  return file
}

export async function readPicture(file: string): Promise<Uint8Array | 'gone'> {
  try {
    return await readFile(pathOf(file))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'gone'
    throw error
  }
}

export const deletePicture = (file: string) => rm(pathOf(file), { force: true })
