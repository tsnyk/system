import { immich, type ImmichResult } from '../client'
import type { Asset } from '../types'

/** Server only. Memories: photos of this day in earlier years, and birthdays, which Immich makes itself. */

export interface Memory {
  id: string
  type: 'on_this_day' | 'birthday'
  data: { year: number; personId?: string; personName?: string }
  /** The day in the past */
  memoryAt: string
  showAt?: string
  seenAt?: string
  isSaved: boolean
  assets: Asset[]
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The memories of one day, newest year first. Null when the day is not valid. */
export async function getMemories(day: string): Promise<ImmichResult<Memory[]> | null> {
  if (!DAY.test(day) || Number.isNaN(Date.parse(day))) return null
  return sorted(await immich<Memory[]>('/memories', { query: { for: day } }))
}

/** The ones kept with the heart, whatever day they are from. */
export async function getSavedMemories() {
  return sorted(await immich<Memory[]>('/memories', { query: { isSaved: true } }))
}

const sorted = (result: ImmichResult<Memory[]>): ImmichResult<Memory[]> =>
  result.ok
    ? {
        ok: true,
        data: result.data
          .filter((memory) => memory.assets.length > 0)
          .sort((a, b) => b.memoryAt.localeCompare(a.memoryAt)),
      }
    : result

export const updateMemory = (id: string, change: { isSaved?: boolean; seenAt?: string }) =>
  immich<Memory>(`/memories/${id}`, { method: 'PATCH', body: change })

export const deleteMemory = (id: string) => immich<void>(`/memories/${id}`, { method: 'DELETE' })

export const removeFromMemory = (id: string, assetIds: string[]) =>
  immich<unknown>(`/memories/${id}/assets`, { method: 'DELETE', body: { ids: assetIds } })
