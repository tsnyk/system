import { immich } from '../client'
import type { ImmichUser } from '../types'

/** Server only. Partners see each other's whole timeline (not the archive, trash or locked folder). */

export interface Partner extends ImmichUser {
  /** Shown between your own photos, for a partner who shares with you. */
  inTimeline?: boolean
}

export const getPartners = (direction: 'shared-by' | 'shared-with') =>
  immich<Partner[]>('/partners', { query: { direction } })

/** Everyone else on the server, as far as the key may see them. */
export const getUsers = () => immich<ImmichUser[]>('/users')

export const addPartner = (id: string) =>
  immich<Partner>('/partners', { method: 'POST', body: { sharedWithId: id } })

export const removePartner = (id: string) => immich<void>(`/partners/${id}`, { method: 'DELETE' })

export const showPartner = (id: string, inTimeline: boolean) =>
  immich<Partner>(`/partners/${id}`, { method: 'PUT', body: { inTimeline } })
