import { immich, immichConfig, type ImmichResult } from '@/apps/immich/client'
import type { SearchPage } from '@/apps/immich/types'
import { getEnv } from '@/lib/env'

import { queueAssets } from '../db/slips'
import { FinanceError } from '../errors'
import { MAX_SLIPS } from '../schema'
import { fileHash } from '../imports/file-hash'

/** Server only. Immich only narrows the photos down; each one is read here to decide. */

/** Words on slips. Immich may not read Thai, so there are English ones and numbers of no use here. */
const WORDS = [
  'โอนเงินสำเร็จ',
  'รหัสอ้างอิง',
  'เลขที่รายการ',
  'ค่าธรรมเนียม',
  'truemoney',
  'transfer completed',
  'transaction successful',
]
const LOOKS_LIKE = ['bank transfer slip screenshot', 'mobile payment receipt screenshot']
/** Asking for a likeness never ends: Immich puts every photo in order. */
const MOST_ALIKE = 360
const TIMEOUT_MS = 60_000

export const hasImmich = () => immichConfig() !== null

const FILTER = { visibility: { in: ['timeline', 'archive'] }, type: { eq: 'IMAGE' } }

/** Queues the photos that may be slips and were not looked at before. */
export async function findSlipsInImmich(): Promise<{ queued: number }> {
  const found = new Map<string, string>()
  const problems: string[] = []
  let answered = false

  const collect = async (path: string, body: Record<string, unknown>, most: number) => {
    let cursor: string | null | undefined
    let seen = 0
    do {
      const page: ImmichResult<SearchPage> = await immich<SearchPage>(path, {
        method: 'POST',
        body: { size: 120, ...body, ...(cursor ? { cursor } : {}) },
        timeoutMs: TIMEOUT_MS,
      })
      if (!page.ok) {
        problems.push(page.error.message)
        return
      }
      answered = true
      const { items, nextCursor } = page.data.assets
      for (const { id, originalFileName } of items) {
        if (found.size < MAX_SLIPS) found.set(id, originalFileName)
      }
      seen += items.length
      cursor = items.length > 0 ? nextCursor : null
    } while (cursor && seen < most && found.size < MAX_SLIPS)
  }

  for (const word of WORDS) {
    await collect('/search/metadata', { filter: { ...FILTER, ocr: { matches: word } } }, MAX_SLIPS)
  }
  for (const query of LOOKS_LIKE) {
    await collect('/search/smart', { filter: FILTER, query }, MOST_ALIKE)
  }
  if (!answered) throw new FinanceError(problems[0] ?? 'Immich did not answer.')

  const assets = [...found].map(([id, fileName]) => ({
    key: fileHash(Buffer.from(`immich:${id}`)),
    id,
    fileName: (fileName ?? 'Photo').slice(0, 200),
  }))
  return { queued: assets.length ? await queueAssets(assets) : 0 }
}

/** Immich's preview is a JPEG large enough to read, whatever format the photo has. */
export async function fetchPreview(assetId: string): Promise<Uint8Array | 'gone'> {
  const { IMMICH_API_KEY, IMMICH_URL } = getEnv()
  const { buildImmichUrl } = await import('@/apps/immich/client')
  const response = await fetch(
    buildImmichUrl(IMMICH_URL, `/assets/${assetId}/thumbnail`, { size: 'preview' }),
    {
      headers: { 'x-api-key': IMMICH_API_KEY ?? '' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  )
  if (response.status === 404 || response.status === 400) return 'gone'
  if (!response.ok) throw new Error(`Immich answered ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}
