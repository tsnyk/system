import type { ZXingModuleOverrides } from 'zxing-wasm/reader'

/** Width / height of the camera picture in the dialog. Only what is visible there is read. */
export const VIEW_ASPECT = 4 / 3

const PAUSE_MS = 150
const MAX_FRAME_WIDTH = 960
const MAX_PHOTO_SIDE = 2400

export type ScanProblem = 'denied' | 'no-camera' | 'busy' | 'insecure' | 'reader' | 'unknown'

export type BarcodeFormat = 'EAN13' | 'EAN8' | 'UPCA'

/** What a scan looks for. */
export interface ScanTarget {
  formats: BarcodeFormat[]
  /** the number to hand over for a code that was read, or null to refuse it */
  accept: (code: string) => string | null
}

/** Finds the numbers in a picture; EAN-13 unless told otherwise. */
export type BarcodeReader = (image: ImageData, formats?: BarcodeFormat[]) => Promise<string[]>

let reader: Promise<BarcodeReader> | null = null

/** Our own server's copy: by default zxing-wasm downloads this file from a public CDN. */
const ownWasm = (): ZXingModuleOverrides => {
  const url = new URL('zxing-wasm/reader/zxing_reader.wasm', import.meta.url).href
  return { locateFile: () => url }
}

/** Downloads the barcode reader once, when it is first needed. After a failure it tries again. */
export function loadReader(overrides: () => ZXingModuleOverrides = ownWasm) {
  reader ??= importReader(overrides).catch((error) => {
    reader = null
    throw error
  })
  return reader
}

async function importReader(overrides: () => ZXingModuleOverrides): Promise<BarcodeReader> {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader')
  await prepareZXingModule({ overrides: overrides(), fireImmediately: true })
  return async (image, formats = ['EAN13']) => {
    // The price code next to an ISBN (5 more digits) is ignored by default.
    const results = await readBarcodes(image, { formats, maxNumberOfSymbols: 4 })
    return results.filter((result) => result.isValid).map((result) => result.text)
  }
}

export type Verdict = { code: string } | 'refused' | null

/** The wanted number among the codes read. Never guesses: `accept` decides. */
export function judge(codes: string[], accept: ScanTarget['accept']): Verdict {
  const code = codes.map(accept).find(Boolean)
  if (code) return { code }
  return codes.length > 0 ? 'refused' : null
}

/** For moving pictures: a code only counts once two readings in a row contain it. */
export function createConfirmer(accept: ScanTarget['accept']) {
  let previous: string[] = []
  return (codes: string[]): Verdict => {
    // A blurred frame without any code is not a reading.
    if (codes.length === 0) return null
    const confirmed = codes.filter((code) => previous.includes(code))
    previous = codes
    return judge(confirmed, accept)
  }
}

/** The centre part of a picture that `object-fit: cover` shows. */
export function visiblePart(width: number, height: number, aspect = VIEW_ASPECT) {
  const w = Math.min(width, Math.round(height * aspect))
  const h = Math.min(height, Math.round(width / aspect))
  return { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), width: w, height: h }
}

type Part = ReturnType<typeof visiblePart>

function pixels(
  source: CanvasImageSource,
  part: Part,
  scale: number,
  canvas = document.createElement('canvas'),
): ImageData {
  canvas.width = Math.round(part.width * scale)
  canvas.height = Math.round(part.height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No canvas')
  const { x, y, width, height } = part
  context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height)
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** Reads the barcode in a photo. Rejects when the file is not a picture this browser can open. */
export async function scanPhoto(file: Blob, { formats, accept }: ScanTarget): Promise<Verdict> {
  const [read, bitmap] = await Promise.all([loadReader(), createImageBitmap(file)])
  const { width, height } = bitmap
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height))
  const image = pixels(bitmap, { x: 0, y: 0, width, height }, scale)
  bitmap.close()
  return judge(await read(image, formats), accept)
}

function problemOf(error: unknown): ScanProblem {
  switch (error instanceof Error || error instanceof DOMException ? error.name : '') {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'no-camera'
    case 'NotReadableError':
    case 'AbortError':
      return 'busy'
    default:
      return 'unknown'
  }
}

export interface ScanEvents {
  /** called once; the camera is already off */
  onFound: (code: string) => void
  /** a barcode that is not accepted; scanning goes on */
  onRefused: () => void
  /** the camera is off and stays off */
  onProblem: (problem: ScanProblem) => void
}

/**
 * Shows the rear camera in `video` and looks for a barcode until one is found or the returned
 * function is called. The camera is off while the page is hidden.
 */
export function scanCamera(
  video: HTMLVideoElement,
  events: ScanEvents,
  target: ScanTarget,
): () => void {
  let stopRun = () => {}
  const stop = () => {
    document.removeEventListener('visibilitychange', restart)
    stopRun()
  }
  const restart = () => {
    stopRun()
    if (document.hidden) return
    stopRun = runCamera(
      video,
      {
        ...events,
        onFound: (code) => {
          stop()
          events.onFound(code)
        },
        onProblem: (problem) => {
          stop()
          events.onProblem(problem)
        },
      },
      target,
    )
  }
  document.addEventListener('visibilitychange', restart)
  restart()
  return stop
}

function runCamera(
  video: HTMLVideoElement,
  events: ScanEvents,
  { formats, accept }: ScanTarget,
): () => void {
  let stopped = false
  let stream: MediaStream | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    stopped = true
    clearTimeout(timer)
    if (!stream) return
    stream.getTracks().forEach((track) => track.stop())
    stream = null
    video.srcObject = null
  }
  const fail = (problem: ScanProblem) => {
    if (!stopped) events.onProblem(problem)
  }

  const showCamera = async () => {
    const opened = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
    })
    // Permission can arrive after the dialog was closed.
    if (stopped) return opened.getTracks().forEach((track) => track.stop())
    stream = opened
    // Fires when something else takes the camera away, not on our own stop().
    opened.getVideoTracks()[0]?.addEventListener('ended', () => fail('busy'))
    video.srcObject = opened
    // Not fatal: the element also has autoplay, and reading waits for a picture.
    await video.play().catch(() => undefined)
  }

  const readFrames = (read: BarcodeReader) => {
    const canvas = document.createElement('canvas')
    const confirm = createConfirmer(accept)
    // The next frame is only taken once this one is done, so readings never overlap.
    const next = async () => {
      if (video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        const part = visiblePart(video.videoWidth, video.videoHeight)
        const scale = Math.min(1, MAX_FRAME_WIDTH / part.width)
        const verdict = confirm(await read(pixels(video, part, scale, canvas), formats))
        if (stopped) return
        if (verdict === 'refused') events.onRefused()
        else if (verdict) return events.onFound(verdict.code)
      }
      timer = setTimeout(() => next().catch(() => fail('reader')), PAUSE_MS)
    }
    return next()
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    // Browsers hide the camera completely on pages without HTTPS.
    timer = setTimeout(() => fail(window.isSecureContext ? 'no-camera' : 'insecure'))
    return stop
  }
  const camera = showCamera()
  camera.catch((error) => fail(problemOf(error)))
  loadReader()
    .then(async (read) => {
      await camera.catch(() => undefined)
      if (!stopped) await readFrames(read)
    })
    .catch(() => fail('reader'))
  return stop
}
