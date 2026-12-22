// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

import sharp from 'sharp'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer'

import {
  createConfirmer,
  judge,
  loadReader,
  scanCamera,
  visiblePart,
  type BarcodeFormat,
  type BarcodeReader,
  type ScanEvents,
} from '@/components/scanner/scan'
import { ISBN_SCAN } from '@/apps/books/isbn-scan'
import { PRODUCT_SCAN } from '@/apps/items/lookup/barcode'

// Drawing and decoding are slow on a busy machine.
vi.setConfig({ testTimeout: 30_000 })

const ISBN = '9786161843441'
const STORE = '8850999320007'
const { accept } = ISBN_SCAN

const require = createRequire(import.meta.url)
const wasm = (name: string) => {
  const bytes = readFileSync(require.resolve(`zxing-wasm/${name}`))
  return { wasmBinary: new Uint8Array(bytes).buffer }
}

let read: BarcodeReader
beforeAll(async () => {
  await prepareZXingModule({ overrides: wasm('writer/zxing_writer.wasm'), fireImmediately: true })
  read = await loadReader(() => wasm('reader/zxing_reader.wasm'))
})

/** A drawn barcode on a white page, as the camera would see it. */
async function picture(
  text: string,
  {
    rotate = 0,
    width = 500,
    blur = 0,
    format = 'EAN13',
  }: { rotate?: number; width?: number; blur?: number; format?: BarcodeFormat } = {},
) {
  const { svg, error } = await writeBarcode(text, { format, addQuietZones: true })
  if (error) throw new Error(error)
  const white = { r: 255, g: 255, b: 255, alpha: 1 }
  const code = await sharp(Buffer.from(svg), { density: 600 })
    .flatten({ background: white })
    .resize({ width, height: Math.round(width * 0.6), fit: 'fill' })
    .rotate(rotate, { background: white })
    .toBuffer()
  let page = sharp({ create: { width: 960, height: 720, channels: 3, background: white } })
    .composite([{ input: code }])
    .png()
  if (blur) page = sharp(await page.toBuffer()).blur(blur)
  const { data, info } = await sharp(await page.toBuffer())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return {
    data: new Uint8ClampedArray(data),
    width: info.width,
    height: info.height,
  } as ImageData
}

describe('reading barcodes', () => {
  it.each([
    ['upright', {}],
    ['tilted', { rotate: 12 }],
    ['on its side', { rotate: 90 }],
    ['upside down', { rotate: 180 }],
    ['small', { width: 230 }],
    ['slightly blurred', { blur: 1.5 }],
  ])('%s', async (_name, options) => {
    expect(await read(await picture(ISBN, options))).toEqual([ISBN])
  })

  it('ignores the price code next to the ISBN', async () => {
    expect(await read(await picture(`${ISBN}+52995`))).toEqual([ISBN])
  })

  it('reads a store barcode, which is not accepted as a book', async () => {
    const codes = await read(await picture(STORE))
    expect(codes).toEqual([STORE])
    expect(judge(codes, accept)).toBe('refused')
  })

  it.each([
    ['EAN13', '4582819850473', '4582819850473'],
    ['EAN8', '49123456', '49123456'],
    ['UPCA', '036000291452', '0036000291452'],
  ] as const)('reads %s for items', async (format, text, barcode) => {
    const image = await picture(text, { format })
    const codes = await read(image, PRODUCT_SCAN.formats)
    expect(judge(codes, PRODUCT_SCAN.accept)).toEqual({ code: barcode })
    expect(judge(await read(image, ISBN_SCAN.formats), accept)).not.toEqual({ code: barcode })
  })

  it('finds nothing on an empty page', async () => {
    const empty = { data: new Uint8ClampedArray(400 * 300 * 4).fill(255), width: 400, height: 300 }
    expect(await read(empty as ImageData)).toEqual([])
  })
})

describe('accepting a code', () => {
  it('needs the same ISBN twice in a row', () => {
    const confirm = createConfirmer(accept)
    expect(confirm([ISBN])).toBeNull()
    expect(confirm(['9784088725093'])).toBeNull()
    expect(confirm([ISBN])).toBeNull()
    expect(confirm([])).toBeNull()
    expect(confirm([ISBN])).toEqual({ code: ISBN })
  })

  it('prefers the ISBN when a store barcode is next to it', () => {
    expect(judge([STORE, ISBN], accept)).toEqual({ code: ISBN })
  })

  it('refuses wrong check digits and printed music', () => {
    expect(judge(['9786161843448'], accept)).toBe('refused')
    expect(judge(['9790260000438'], accept)).toBe('refused')
  })
})

it('reads only the part of the camera picture that is visible', () => {
  expect(visiblePart(1280, 720)).toEqual({ x: 160, y: 0, width: 960, height: 720 })
  expect(visiblePart(720, 1280)).toEqual({ x: 0, y: 370, width: 720, height: 540 })
})

describe('the camera', () => {
  const tracks: { stop: ReturnType<typeof vi.fn>; addEventListener: () => void }[] = []
  const events = () =>
    ({ onFound: vi.fn(), onRefused: vi.fn(), onProblem: vi.fn() }) satisfies ScanEvents
  const openCamera = async () => {
    const track = { stop: vi.fn(), addEventListener: () => undefined }
    tracks.push(track)
    return { getTracks: () => [track], getVideoTracks: () => [track] }
  }
  let getUserMedia: ReturnType<typeof vi.fn>
  let stop = () => {}
  const start = (element: HTMLVideoElement, on: ScanEvents) => {
    stop = scanCamera(element, on, ISBN_SCAN)
  }
  let hidden = false
  let frame: ImageData

  /** A video element that always shows `frame`. */
  const video = () => {
    const element = {
      srcObject: null,
      HAVE_CURRENT_DATA: 2,
      readyState: 4,
      videoWidth: 960,
      videoHeight: 720,
    }
    return Object.assign(element, { play: async () => undefined }) as unknown as HTMLVideoElement
  }
  const setHidden = (value: boolean) => {
    hidden = value
    document.dispatchEvent(new Event('visibilitychange'))
  }

  beforeEach(() => {
    tracks.length = 0
    hidden = false
    getUserMedia = vi.fn(openCamera)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => ({ drawImage: () => undefined, getImageData: () => frame }) as never,
    )
  })
  afterEach(() => {
    stop()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('finds the ISBN once and turns itself off', async () => {
    frame = await picture(ISBN)
    const on = events()
    start(video(), on)
    await vi.waitFor(() => expect(on.onFound).toHaveBeenCalledWith(ISBN), 15_000)
    expect(tracks[0].stop).toHaveBeenCalled()
    setHidden(false)
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(on.onFound).toHaveBeenCalledTimes(1)
  })

  it('goes on after a store barcode', async () => {
    frame = await picture(STORE)
    const on = events()
    start(video(), on)
    await vi.waitFor(() => expect(on.onRefused).toHaveBeenCalled(), 15_000)
    expect(tracks[0].stop).not.toHaveBeenCalled()
    frame = await picture(ISBN)
    await vi.waitFor(() => expect(on.onFound).toHaveBeenCalledWith(ISBN), 15_000)
  })

  it('is released when permission arrives after closing', async () => {
    let allow!: () => void
    getUserMedia.mockImplementation(async () => {
      await new Promise<void>((resolve) => (allow = resolve))
      return openCamera()
    })
    const element = video()
    start(element, events())
    stop()
    allow()
    await vi.waitFor(() => expect(tracks[0]?.stop).toHaveBeenCalled())
    expect(element.srcObject).toBeNull()
  })

  it('is off while the page is hidden', async () => {
    const element = video()
    start(element, events())
    await vi.waitFor(() => expect(element.srcObject).not.toBeNull())
    setHidden(true)
    expect(tracks[0].stop).toHaveBeenCalled()
    setHidden(false)
    await vi.waitFor(() => expect(tracks).toHaveLength(2))
    stop()
    await vi.waitFor(() => expect(tracks[1].stop).toHaveBeenCalled())
  })

  it.each([
    ['NotAllowedError', 'denied'],
    ['NotFoundError', 'no-camera'],
    ['NotReadableError', 'busy'],
  ])('explains %s', async (name, problem) => {
    getUserMedia.mockRejectedValue(new DOMException('', name))
    const on = events()
    start(video(), on)
    await vi.waitFor(() => expect(on.onProblem).toHaveBeenCalledWith(problem))
  })

  it('explains a page without HTTPS', async () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('isSecureContext', false)
    const on = events()
    start(video(), on)
    await vi.waitFor(() => expect(on.onProblem).toHaveBeenCalledWith('insecure'))
  })
})
