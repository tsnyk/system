import { notFound } from 'next/navigation'
import { cache } from 'react'

import { requireSession } from '@/auth/session'

import { getMonitor } from './service'
import type { Monitor } from './types'

/** The monitor of an /-/status/[id] page, or its 404. Memoized for page and metadata. */
export const getMonitorOr404 = cache(async (id: string): Promise<Monitor> => {
  await requireSession()
  const monitor = /^[1-9]\d{0,8}$/.test(id) ? await getMonitor(Number(id)) : null
  if (!monitor) notFound()
  return monitor
})
