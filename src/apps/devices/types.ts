/** Contract between the Devices database, API and UI. */

export const DEVICE_KINDS = [
  'desktop',
  'laptop',
  'phone',
  'tablet',
  'server',
  'router',
  'watch',
  'console',
  'other',
] as const
export type DeviceKind = (typeof DEVICE_KINDS)[number]

export const DEVICE_STATUSES = ['in_use', 'spare', 'broken', 'sold', 'retired'] as const
export type DeviceStatus = (typeof DEVICE_STATUSES)[number]

/** Anything else about a device, as plain JSON: `{ "gpu": "RTX 4070", "screen": { "inches": 14 } }`. */
export type DeviceSpecs = Record<string, unknown>

/** Only the name is required; everything unknown is null (lists: empty, specs: `{}`). */
export interface Device {
  id: number
  /**
   * Stable key for devices that report themselves (`PUT /devices/by-key/<key>`), such as the
   * serial number or the hostname. Unique, compared without case.
   */
  key: string | null
  name: string
  kind: DeviceKind
  status: DeviceStatus
  manufacturer: string | null
  model: string | null
  serialNumber: string | null
  /** e.g. "Windows 11", "macOS", "Android" */
  os: string | null
  osVersion: string | null
  hostname: string | null
  ipAddresses: string[]
  /** "AA:BB:CC:DD:EE:FF" */
  macAddresses: string[]
  cpu: string | null
  /** as written, e.g. "16 GB" */
  ram: string | null
  /** as written, e.g. "512 GB SSD + 2 TB HDD" */
  storage: string | null
  /** YYYY-MM-DD */
  purchasedOn: string | null
  /** decimal string ("32900.00") so no cents are lost */
  price: string | null
  /** ISO 4217, "THB" by default */
  currency: string
  shop: string | null
  /** YYYY-MM-DD */
  warrantyUntil: string | null
  /** where it is */
  location: string | null
  /** who uses it */
  owner: string | null
  notes: string | null
  tags: string[]
  specs: DeviceSpecs
  photo: DevicePhoto | null
  /** last time it reported itself by its key */
  lastSeenAt: string | null
  createdAt: string
  updatedAt: string
}

export interface DevicePhoto {
  width: number
  height: number
  /** changes with every new photo, for cache busting */
  updatedAt: string
}

/** Fields a client sends. */
export type DeviceInput = Pick<Device, 'name'> &
  Partial<{
    [K in keyof Omit<Device, 'id' | 'name' | 'photo' | 'lastSeenAt' | 'createdAt' | 'updatedAt'>]:
      Device[K] | null
  }>

export const DEVICE_SORTS = ['recent', 'name', 'purchased', 'warranty', 'seen'] as const
export type DeviceSort = (typeof DEVICE_SORTS)[number]

export interface DeviceQuery {
  q: string
  kind?: DeviceKind
  status?: DeviceStatus
  manufacturer?: string
  location?: string
  owner?: string
  tag?: string
  sort: DeviceSort
  page: number
  limit: number
}

export interface DeviceList {
  devices: Device[]
  total: number
  page: number
  limit: number
  totalPages: number
}

/** Values used before, most used first: filters and suggestions while typing. */
export interface DeviceFacets {
  manufacturers: string[]
  locations: string[]
  owners: string[]
  shops: string[]
  os: string[]
  tags: string[]
}
