import type { ActionResult } from '@/apps/cms/admin/result'
import type { MediaSummary } from '@/apps/cms/admin/services/media'

export const MEDIA_UPLOAD_URL = '/admin/media/upload'

/** POST a media upload via XHR so `onProgress` receives 0–100 as bytes are sent. */
export function uploadMediaWithProgress(
  data: FormData,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<ActionResult<MediaSummary>> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', MEDIA_UPLOAD_URL)
    xhr.responseType = 'json'
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      const body = xhr.response as ActionResult<MediaSummary> | null
      if (body && typeof body === 'object' && 'ok' in body) resolve(body)
      else
        resolve({ ok: false, error: xhr.status === 413 ? 'File is too large.' : 'Upload failed' })
    }
    xhr.onerror = () => resolve({ ok: false, error: 'Network error. Please try again.' })
    xhr.onabort = () => resolve({ ok: false, error: 'Upload cancelled' })
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(data)
  })
}
