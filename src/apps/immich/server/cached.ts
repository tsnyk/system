import { cache } from 'react'

import { immich } from '../client'
import { getMe } from './service'
import type { ServerFeatures } from '../types'

/** Server only. */
export const getFeatures = cache(() => immich<ServerFeatures>('/server/features'))

/** Whose key it is. Asked once per page. */
export const getUser = cache(getMe)

export const isAdmin = async () => {
  const me = await getUser()
  return me.ok && me.data.isAdmin === true
}
