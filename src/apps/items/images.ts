import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { getEnv } from '@/lib/env'
import { detectImageType } from '@/lib/image-type'

import { ImageError, ImagesRepo } from './db/images'
import { getItemsPool } from './db/pool'
import { IMAGE_FILE } from './schema'
import type { ItemImage } from './types'

export { detectImageType, ImageError }

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
/** Above the 50 megapixels of current phones, low enough to decode without running out of memory. */
const MAX_MEGAPIXELS = 64
const MAX_SIDE = 1600

const imagesRepo = new ImagesRepo(getItemsPool)

const filePath = (file: string) =>
  path.join(/* turbopackIgnore: true */ path.resolve(getEnv().ITEMS_DIR), file)

/** Turns any accepted photo into an upright WebP without metadata (photos contain GPS). */
export async function processImage(
  data: Buffer,
): Promise<{ data: Buffer; width: number; height: number }> {
  if (data.length > MAX_IMAGE_BYTES) {
    throw new ImageError('This photo is too large. The limit is 15 MB.')
  }
  const type = detectImageType(data)
  if (!type) throw new ImageError('Use a JPEG, PNG, WebP, AVIF or GIF image.')
  try {
    const image = sharp(data, { limitInputPixels: MAX_MEGAPIXELS * 1_000_000, failOn: 'error' })
    const result = await image
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true })
    return { data: result.data, width: result.info.width, height: result.info.height }
  } catch (error) {
    if (/pixel limit/i.test(String(error))) {
      throw new ImageError(`This photo is too large. The limit is ${MAX_MEGAPIXELS} megapixels.`)
    }
    if (type === 'heic') {
      throw new ImageError('HEIC photos cannot be read here. Save it as JPEG and try again.')
    }
    throw new ImageError('This image is damaged and cannot be read.')
  }
}

/** Stores an uploaded photo. It is deleted after a day unless an item uses it. */
export async function saveImage(data: Buffer): Promise<ItemImage> {
  const processed = await processImage(data)
  const image = {
    file: `${randomUUID()}.webp`,
    width: processed.width,
    height: processed.height,
  }
  // Recorded first, so a crash cannot leave a file nobody knows about.
  await imagesRepo.add(image)
  try {
    await writeAtomically(filePath(image.file), processed.data)
  } catch (error) {
    await imagesRepo.discard(image.file).catch(() => undefined)
    throw error
  }
  await sweepImages()
  return image
}

export async function openImage(file: string): Promise<{ data: Buffer; type: string } | null> {
  if (!IMAGE_FILE.test(file)) return null
  try {
    return { data: await readFile(filePath(file)), type: 'image/webp' }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** Deletes files no item uses any more. What fails stays marked and is tried again next time. */
export async function sweepImages(): Promise<void> {
  try {
    for (const file of await imagesRepo.discarded()) {
      if (!IMAGE_FILE.test(file)) continue
      await rm(filePath(file), { force: true })
      await rm(`${filePath(file)}.tmp`, { force: true })
      await imagesRepo.forget(file)
    }
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'error', msg: 'items_image_cleanup_failed', err: String(error) }),
    )
  }
}

async function writeAtomically(target: string, data: Buffer): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true })
  const handle = await open(`${target}.tmp`, 'wx')
  try {
    await handle.writeFile(data)
    await handle.sync()
  } finally {
    await handle.close()
  }
  await rename(`${target}.tmp`, target)
}
