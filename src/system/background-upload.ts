import {
  BACKGROUND_URL,
  MAX_BACKGROUND_IMAGE_MB,
  MAX_BACKGROUND_VIDEO_MB,
  type BackgroundFiles,
} from './background'

/** Browser side of choosing a background: what it is, a still picture of a video, and sending both. */

export interface PickedBackground {
  file: File
  kind: 'image' | 'video'
  /** Of the file, for the preview */
  url: string
  /** A video's still picture */
  still: { blob: Blob; url: string } | null
}

export type UploadAnswer =
  { ok: true; files: Partial<BackgroundFiles> } | { ok: false; error: string }

const MB = 1024 * 1024
/** The still picture is only seen before a video plays, or instead of it. */
const STILL_SIDE = 2560

/** The message is meant for the user. */
export class PickError extends Error {}

export async function pickBackground(file: File): Promise<PickedBackground> {
  const kind =
    file.type.startsWith('video/') || /\.(mp4|m4v|webm|mov)$/i.test(file.name) ? 'video' : 'image'
  const limit = kind === 'video' ? MAX_BACKGROUND_VIDEO_MB : MAX_BACKGROUND_IMAGE_MB
  if (file.size === 0) throw new PickError('This file is empty.')
  if (file.size > limit * MB) {
    const size = (file.size / MB).toFixed(0)
    throw new PickError(
      `This ${kind} is too large (${size} MB). The limit is ${limit} MB.` +
        (kind === 'video' ? ' A shorter or smaller one also saves battery.' : ''),
    )
  }
  const url = URL.createObjectURL(file)
  try {
    if (kind === 'image') {
      await loadImage(url)
      return { file, kind, url, still: null }
    }
    const blob = await stillOf(url)
    return { file, kind, url, still: { blob, url: URL.createObjectURL(blob) } }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

export function releaseBackground(picked: PickedBackground | null) {
  if (!picked) return
  URL.revokeObjectURL(picked.url)
  if (picked.still) URL.revokeObjectURL(picked.still.url)
}

function loadImage(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve()
    image.onerror = () =>
      reject(new PickError('This image cannot be read. Use a JPEG, PNG, WebP, AVIF or GIF.'))
    image.src = url
  })
}

/** The first frame. Also proves that this browser can play the video. */
function stillOf(url: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    let done = false
    const finish = (run: () => void) => {
      if (done) return
      done = true
      clearTimeout(timer)
      run()
      video.removeAttribute('src')
      video.load()
    }
    const fail = () =>
      finish(() => reject(new PickError('This browser cannot play this video. Use MP4 or WebM.')))
    const timer = setTimeout(fail, 20_000)
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.onerror = fail
    // Seeking makes iOS decode a frame at all; the very start is the frame the loop begins with.
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.01, video.duration || 0.01)
    }
    video.onseeked = () => {
      const { videoWidth: width, videoHeight: height } = video
      const scale = Math.min(1, STILL_SIDE / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      const context = canvas.getContext('2d')
      // No size: only sound, or a picture format this browser cannot show.
      if (!canvas.width || !canvas.height || !context) return fail()
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => (blob ? finish(() => resolve(blob)) : fail()), 'image/jpeg', 0.9)
    }
    video.src = url
    video.load()
  })
}

/** Sends one file with XHR, so that `onProgress` gets 0 to 1 while it goes out. */
export function sendBackground(
  kind: 'image' | 'video',
  body: Blob,
  onProgress: (part: number) => void,
  signal: AbortSignal,
): Promise<UploadAnswer> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve({ ok: false, error: 'Cancelled.' })
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', `${BACKGROUND_URL}?kind=${kind}`)
    xhr.responseType = 'json'
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    xhr.onload = () => {
      const answer = xhr.response as UploadAnswer | null
      if (answer && typeof answer === 'object' && 'ok' in answer) resolve(answer)
      else if (xhr.status === 413) resolve({ ok: false, error: 'This file is too large.' })
      else resolve({ ok: false, error: 'The upload failed. Please try again.' })
    }
    xhr.onerror = () =>
      resolve({ ok: false, error: 'Could not reach the server. Nothing was changed; try again.' })
    xhr.onabort = () => resolve({ ok: false, error: 'Cancelled.' })
    signal.addEventListener('abort', () => xhr.abort())
    xhr.send(body)
  })
}
