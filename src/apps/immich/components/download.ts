'use client'

import { dataUrl, downloadHref } from '../href'
import type { DownloadPlan } from '../server/transfers'
import { postJson } from './use-data'

/** Downloads one file as it is, or many photos as one or more ZIP files. */
export async function downloadPhotos(
  wanted: { assetIds: string[] } | { albumId: string },
  name = 'Photos',
): Promise<void> {
  if ('assetIds' in wanted && wanted.assetIds.length === 1) {
    const link = document.createElement('a')
    link.href = downloadHref(wanted.assetIds[0])
    link.download = ''
    link.click()
    return
  }
  const { archives } = await postJson<DownloadPlan>(dataUrl('download-plan'), wanted)
  if (archives.length === 0) throw new Error('There is nothing to download.')
  for (const [i, archive] of archives.entries()) {
    // A form instead of fetch: the browser writes the file to disk while it arrives.
    const frame = document.createElement('iframe')
    frame.name = `immich-download-${Date.now()}-${i}`
    frame.hidden = true
    const form = document.createElement('form')
    form.method = 'POST'
    form.action = dataUrl('archive')
    form.target = frame.name
    form.hidden = true
    const fields = {
      ids: archive.assetIds.join(','),
      name: archives.length > 1 ? `${name} ${i + 1}` : name,
    }
    for (const [key, value] of Object.entries(fields)) {
      const input = document.createElement('input')
      input.type = 'hidden'
      input.name = key
      input.value = value
      form.append(input)
    }
    document.body.append(frame, form)
    form.submit()
    form.remove()
    setTimeout(() => frame.remove(), 60 * 60_000)
    if (i < archives.length - 1) await new Promise((resolve) => setTimeout(resolve, 1500))
  }
}
