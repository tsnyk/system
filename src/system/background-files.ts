import { randomUUID } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { access, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'

import sharp from 'sharp'

import { getEnv } from '@/lib/env'
import { detectImageType } from '@/lib/image-type'

import {
  BACKGROUND_FILE,
  MAX_BACKGROUND_IMAGE_MB,
  MAX_BACKGROUND_VIDEO_MB,
  type BackgroundFiles,
} from './background'

/** Server only. The files of the own backgrounds, in BACKGROUND_DIR. */

/** The message is meant for the user. */
export class BackgroundError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 413 | 500 = 400,
  ) {
    super(message)
    this.name = 'BackgroundError'
  }
}

const MB = 1024 * 1024
/** A 4K screen */
const MAX_SIDE = 3840
/** Shorter side of the version for phones, which show only a part of a wide picture. */
const SMALL_SIDE = 1400
/** Above the 50 megapixels of current phones, low enough to decode without running out of memory. */
const MAX_MEGAPIXELS = 64
/** An upload nobody saved is deleted after this long. */
const UNUSED_MS = 24 * 60 * 60_000

const folder = () => path.resolve(/* turbopackIgnore: true */ getEnv().BACKGROUND_DIR)
const filePath = (file: string) => {
  if (!BACKGROUND_FILE.test(file)) throw new Error('Invalid background file name')
  return path.join(folder(), file)
}

const FOLDER_PROBLEM =
  'The folder for backgrounds (data/system/background) is missing or cannot be written to.'

/** What is wrong with the folder, in words, or null. */
export async function backgroundFolderProblem(): Promise<string | null> {
  try {
    await mkdir(folder(), { recursive: true })
    await access(folder(), constants.W_OK)
    return null
  } catch {
    return FOLDER_PROBLEM
  }
}

/**
 * What the first bytes say, whatever the file is called. QuickTime (.mov) is the same container as
 * MP4 and browsers that can play one can play it under that name too.
 */
export function detectVideoType(head: Buffer): 'mp4' | 'webm' | null {
  if (head.length < 16) return null
  if (head.toString('latin1', 4, 8) === 'ftyp') {
    // AVIF and HEIC pictures are in this container as well.
    return detectImageType(head) ? null : 'mp4'
  }
  // EBML header, with the kind of document in it ("webm", or "matroska", which browsers do not play).
  if (head.readUInt32BE(0) === 0x1a45dfa3) {
    const kind = head.indexOf(Buffer.from([0x42, 0x82]))
    return kind > 0 && head.subarray(kind, kind + 14).includes('webm') ? 'webm' : null
  }
  return null
}

const HEAD_BYTES = 512

/** Streams an upload to a temporary file, and stops as soon as it is too large. */
async function receive(
  body: AsyncIterable<Uint8Array>,
  maxMb: number,
): Promise<{ temporary: string; head: Buffer }> {
  await mkdir(folder(), { recursive: true })
  const temporary = path.join(folder(), `${randomUUID()}.tmp`)
  const handle = await open(temporary, 'wx', 0o600)
  let head = Buffer.alloc(0)
  let size = 0
  try {
    for await (const chunk of body) {
      size += chunk.byteLength
      if (size > maxMb * MB) {
        throw new BackgroundError(`This file is too large. The limit is ${maxMb} MB.`, 413)
      }
      if (head.length < HEAD_BYTES) head = Buffer.concat([head, chunk.subarray(0, HEAD_BYTES)])
      await handle.write(chunk)
    }
    await handle.sync()
  } catch (error) {
    await handle.close().catch(() => undefined)
    await rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
  await handle.close()
  return { temporary, head }
}

/** Problems with the folder get a message of their own; what the user did wrong already has one. */
function explained(error: unknown): unknown {
  const { code } = error as NodeJS.ErrnoException
  if (code === 'EACCES' || code === 'EROFS' || code === 'ENOENT' || code === 'EPERM') {
    return new BackgroundError(FOLDER_PROBLEM, 500)
  }
  if (code === 'ENOSPC') return new BackgroundError('The disk of the server is full.', 500)
  return error
}

/**
 * Stores a picture (or the still picture of a video) as an upright WebP without metadata (photos contain
 * GPS), once for large screens and once for phones. It is deleted after a day unless it is saved.
 */
export async function storeBackgroundImage(
  body: AsyncIterable<Uint8Array>,
): Promise<Pick<BackgroundFiles, 'image' | 'small'>> {
  let temporary: string | null = null
  try {
    const received = await receive(body, MAX_BACKGROUND_IMAGE_MB)
    temporary = received.temporary
    const { large, small } = await processBackground(temporary, received.head)
    const files = { image: `${randomUUID()}.webp`, small: `${randomUUID()}.webp` }
    await writeAtomically(files.image, large)
    await writeAtomically(files.small, small)
    return files
  } catch (error) {
    throw explained(error)
  } finally {
    if (temporary) await rm(temporary, { force: true }).catch(() => undefined)
  }
}

async function processBackground(file: string, head: Buffer) {
  const type = detectImageType(head)
  if (!type) throw new BackgroundError('Use a JPEG, PNG, WebP, AVIF or GIF image.')
  try {
    const large = await sharp(file, {
      limitInputPixels: MAX_MEGAPIXELS * 1_000_000,
      failOn: 'error',
    })
      .autoOrient()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer()
    const small = await sharp(large)
      .resize({ width: SMALL_SIDE, height: SMALL_SIDE, fit: 'outside', withoutEnlargement: true })
      .webp({ quality: 76 })
      .toBuffer()
    return { large, small }
  } catch (error) {
    if (/pixel limit/i.test(String(error))) {
      throw new BackgroundError(
        `This image is too large. The limit is ${MAX_MEGAPIXELS} megapixels.`,
      )
    }
    if (type === 'heic') {
      throw new BackgroundError('HEIC photos cannot be read here. Save it as JPEG and try again.')
    }
    throw new BackgroundError('This image is damaged and cannot be read.')
  }
}

/** Stores a video as it is. It is deleted after a day unless it is saved. */
export async function storeBackgroundVideo(body: AsyncIterable<Uint8Array>): Promise<string> {
  let temporary: string | null = null
  try {
    const received = await receive(body, MAX_BACKGROUND_VIDEO_MB)
    temporary = received.temporary
    const type = detectVideoType(received.head)
    if (!type) throw new BackgroundError('Use an MP4 or WebM video.')
    const file = `${randomUUID()}.${type}`
    await rename(temporary, filePath(file))
    temporary = null
    return file
  } catch (error) {
    throw explained(error)
  } finally {
    if (temporary) await rm(temporary, { force: true }).catch(() => undefined)
  }
}

async function writeAtomically(file: string, data: Buffer): Promise<void> {
  const temporary = path.join(folder(), `${randomUUID()}.tmp`)
  const handle = await open(temporary, 'wx', 0o600)
  try {
    await handle.writeFile(data)
    await handle.sync()
  } finally {
    await handle.close()
  }
  await rename(temporary, filePath(file))
}

export async function statBackground(
  file: string,
): Promise<{ size: number; modifiedAt: string } | null> {
  if (!BACKGROUND_FILE.test(file)) return null
  try {
    const entry = await stat(filePath(file))
    return entry.isFile() ? { size: entry.size, modifiedAt: entry.mtime.toISOString() } : null
  } catch {
    return null
  }
}

export function readBackground(
  file: string,
  range?: { start: number; end: number },
): ReadableStream {
  return Readable.toWeb(createReadStream(filePath(file), range ?? {})) as ReadableStream
}

/** Deletes the files of one background. */
export async function removeBackgroundFiles(files: BackgroundFiles): Promise<void> {
  for (const file of [files.image, files.small, files.video]) {
    if (file) await rm(filePath(file), { force: true })
  }
}

/**
 * Deletes uploads that were never saved, after a day. Files in `keep` and files with other names
 * are never touched. Never fails.
 */
export async function sweepBackgrounds(keep: BackgroundFiles[]): Promise<void> {
  const names = new Set(keep.flatMap((files) => [files.image, files.small, files.video]))
  try {
    for (const name of await readdir(folder())) {
      if (names.has(name)) continue
      if (!BACKGROUND_FILE.test(name) && !/^[0-9a-f-]{36}\.tmp$/.test(name)) continue
      const file = path.join(folder(), name)
      if (Date.now() - (await stat(file)).mtimeMs > UNUSED_MS) await rm(file, { force: true })
    }
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'error', msg: 'background_cleanup_failed', err: String(error) }),
    )
  }
}
