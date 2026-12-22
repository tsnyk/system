import { notFound } from 'next/navigation'
import { cache } from 'react'

import { requireSession } from '@/auth/session'

import { deviceIdSchema } from './schema'
import { devicesRepo } from './service'
import type { Device } from './types'

/** The device of an /-/devices/[id] page, or its 404. Memoized for page and metadata. */
export const getDeviceOr404 = cache(async (id: string): Promise<Device> => {
  await requireSession()
  const parsed = deviceIdSchema.safeParse(id)
  const device = parsed.success ? await devicesRepo.get(parsed.data) : null
  if (!device) notFound()
  return device
})
