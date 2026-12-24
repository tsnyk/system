import { getPayload } from 'payload'

import { booksRepo } from '@/apps/books/service'
import { publishedWhere } from '@/apps/cms/content-api/router'
import config from '@/apps/cms/payload.config'
import { filesRepo } from '@/apps/files/service'
import { getAssetStats } from '@/apps/immich/server/service'
import { fetchTopic } from '@/apps/infrastructure/client'
import type { LiveResult, Topic } from '@/apps/infrastructure/types'
import { itemsRepo } from '@/apps/items/service'

import { cached } from './cached'
import { redact } from './redact'

/** Server only. Everything the public page shows comes from here. */

const TTL: Record<Topic, number> = {
  metrics: 4_000,
  docker: 20_000,
  services: 20_000,
  disks: 5 * 60_000,
}

async function load<T extends Topic>(topic: T): Promise<LiveResult<T>> {
  const result = await fetchTopic(topic)
  // The reason is for the owner; it can name containers and commands.
  if (!result.ok) return { ok: false, error: 'This is not available right now.' }
  return { ok: true, data: redact(topic, result.data) }
}

const LIVE = {
  metrics: cached(TTL.metrics, () => load('metrics')),
  docker: cached(TTL.docker, () => load('docker')),
  services: cached(TTL.services, () => load('services')),
  disks: cached(TTL.disks, () => load('disks')),
}
/** Failures are remembered like answers, so a helper in trouble is not asked over and over. */
export const publicTopic = (topic: Topic): Promise<LiveResult<Topic>> => LIVE[topic]()

/** null when it could not be counted. */
export interface Counts {
  posts: number | null
  books: number | null
  items: number | null
  photos: number | null
  files: number | null
}

const orNull = (count: Promise<number>) =>
  count.catch((error) => {
    console.error(
      JSON.stringify({ level: 'error', msg: 'public_count_failed', err: String(error) }),
    )
    return null
  })

async function countPosts(): Promise<number> {
  const payload = await getPayload({ config })
  // Drafts, scheduled and archived posts are nobody else's business.
  const { totalDocs } = await payload.count({ collection: 'posts', where: publishedWhere() })
  return totalDocs
}

async function countPhotos(): Promise<number> {
  // Only the timeline: archived and trashed photos are not counted.
  const result = await getAssetStats({ visibility: 'timeline' })
  if (!result.ok) throw new Error(result.error.message)
  return result.data.images
}

export const publicCounts = cached(60_000, async (): Promise<Counts> => {
  const [posts, books, items, photos, files] = await Promise.all([
    orNull(countPosts()),
    orNull(booksRepo.list({ limit: 1 }).then(({ total }) => total)),
    orNull(itemsRepo.list({ status: 'owned', limit: 1 }).then(({ total }) => total)),
    orNull(countPhotos()),
    orNull(filesRepo.stats().then(({ files }) => files)),
  ])
  return { posts, books, items, photos, files }
})
