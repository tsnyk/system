import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { logError } from '../errors'
import type { SlipData } from '../types'
import { mergeSlips, parseSlip, parseSlipCode, type SlipCode } from './parse'

/** Server only. Slips are read here and never sent to anyone. */

const MAX_PIXELS = 60_000_000
const TIMEOUT_MS = 60_000

/** The text reader is missing: no slip can be read, so this is not the fault of one. */
export class ReaderMissing extends Error {}

/** Small enough to keep, large enough to read. Throws if it is not a picture. */
export function shrink(bytes: Uint8Array): Promise<Buffer> {
  return sharp(bytes, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({ width: 1400, height: 3200, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#fff' })
    .webp({ quality: 70 })
    .toBuffer()
}

const isComplete = (slip: SlipData | null) => Boolean(slip?.amount && slip.date && slip.payee)

export async function readSlip(image: Uint8Array): Promise<SlipData | null> {
  const picture = sharp(image, { limitInputPixels: MAX_PIXELS })
  const { width } = await picture.metadata()
  // Large and only black or white: the pictures many banks print behind the text disappear.
  const clear = picture
    .clone()
    .flatten({ background: '#fff' })
    .greyscale()
    .normalise()
    .resize({ width: Math.max(width, Math.min(Math.round(width * 1.5), 2000)) })
    .threshold(125)
  const [code, text] = await Promise.all([
    picture.clone().png().toBuffer().then(readCode),
    clear
      .png()
      .toBuffer()
      .then((png) => readText(png, 4)),
  ])
  const slip = parseSlip(text, code)
  if (isComplete(slip)) return slip

  // As it is, line by line: finds pale text and labels far from their values. Dark slips are
  // read better inverted, which Tesseract does itself.
  const plain = await picture.clone().normalise().png().toBuffer()
  return mergeSlips(slip, parseSlip(await readText(plain, 6), code))
}

let codeReader: Promise<typeof import('zxing-wasm/reader')> | null = null

async function loadCodeReader() {
  const reader = await import('zxing-wasm/reader')
  const file = path.join(process.cwd(), 'node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')
  const { buffer, byteOffset, byteLength } = await readFile(file)
  const wasmBinary = buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer
  await reader.prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true })
  return reader
}

/** The code is a help, not a must: without it the text decides. */
async function readCode(png: Buffer): Promise<SlipCode | null> {
  try {
    codeReader ??= loadCodeReader()
    const { readBarcodes } = await codeReader
    const found = await readBarcodes(new Uint8Array(png), { formats: ['QRCode'] })
    for (const { text } of found) {
      const code = parseSlipCode(text)
      if (code) return code
    }
  } catch (error) {
    logError('slip_code_failed', error)
  }
  return null
}

/** `layout`: how Tesseract takes the page apart, 4 in columns and 6 as one block. */
function readText(png: Buffer, layout: 4 | 6): Promise<string> {
  return new Promise((resolve, reject) => {
    const program = spawn(
      'tesseract',
      ['stdin', 'stdout', '-l', 'tha+eng', '--psm', String(layout)],
      {
        // One thread: the machine has other things to do.
        env: { NODE_ENV: process.env.NODE_ENV, PATH: process.env.PATH, OMP_THREAD_LIMIT: '1' },
        stdio: ['pipe', 'pipe', 'ignore'],
        timeout: TIMEOUT_MS,
        killSignal: 'SIGKILL',
      },
    )
    const parts: Buffer[] = []
    program.stdout.on('data', (part: Buffer) => parts.push(part))
    program.stdin.on('error', () => undefined) // it ended early; `close` tells
    program.on('error', (error: NodeJS.ErrnoException) =>
      reject(error.code === 'ENOENT' ? new ReaderMissing('tesseract is not installed') : error),
    )
    program.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(parts).toString('utf8'))
        : reject(new Error(`tesseract ended with ${code}`)),
    )
    program.stdin.end(png)
  })
}
