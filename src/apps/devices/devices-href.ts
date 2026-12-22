import type { Device, DeviceQuery } from './types'

const FILTERS = ['q', 'kind', 'status', 'manufacturer', 'location', 'owner', 'tag'] as const

/** URL of the device list, without parameters that are at their default. */
export function devicesHref(query: Partial<Omit<DeviceQuery, 'limit'>>): string {
  const params = new URLSearchParams()
  for (const key of FILTERS) {
    const value = query[key]
    if (value) params.set(key, value)
  }
  if (query.sort && query.sort !== 'recent') params.set('sort', query.sort)
  if (query.page && query.page > 1) params.set('page', String(query.page))
  return params.size ? `/-/devices?${params}` : '/-/devices'
}

/** The photo for our own pages; the version makes a new photo load at once. */
export const photoSrc = (device: Pick<Device, 'id' | 'photo'>) =>
  device.photo
    ? `/-/devices/photos/${device.id}?v=${encodeURIComponent(device.photo.updatedAt)}`
    : null
