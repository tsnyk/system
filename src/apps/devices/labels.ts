import {
  DevicesIcon,
  GamepadIcon,
  LaptopIcon,
  MonitorIcon,
  RouterIcon,
  ServerIcon,
  SmartphoneIcon,
  TabletIcon,
  WatchIcon,
  type IconType,
} from '@/components/icons'

import {
  DEVICE_KINDS,
  DEVICE_STATUSES,
  type DeviceKind,
  type DeviceSort,
  type DeviceStatus,
} from './types'

export const KIND: Record<DeviceKind, { label: string; icon: IconType }> = {
  desktop: { label: 'Desktop computer', icon: MonitorIcon },
  laptop: { label: 'Laptop', icon: LaptopIcon },
  phone: { label: 'Phone', icon: SmartphoneIcon },
  tablet: { label: 'Tablet', icon: TabletIcon },
  server: { label: 'Server', icon: ServerIcon },
  router: { label: 'Router or network', icon: RouterIcon },
  watch: { label: 'Watch', icon: WatchIcon },
  console: { label: 'Game console', icon: GamepadIcon },
  other: { label: 'Other', icon: DevicesIcon },
}

export const STATUS: Record<
  DeviceStatus,
  { label: string; tone: 'success-light' | 'info-light' | 'destructive-light' | 'secondary' }
> = {
  in_use: { label: 'In use', tone: 'success-light' },
  spare: { label: 'Spare', tone: 'info-light' },
  broken: { label: 'Broken', tone: 'destructive-light' },
  sold: { label: 'Sold', tone: 'secondary' },
  retired: { label: 'Retired', tone: 'secondary' },
}

export interface Choice {
  value: string
  label: string
}
export const KIND_CHOICES: Choice[] = DEVICE_KINDS.map((value) => ({
  value,
  label: KIND[value].label,
}))
export const STATUS_CHOICES: Choice[] = DEVICE_STATUSES.map((value) => ({
  value,
  label: STATUS[value].label,
}))

export const SORT_CHOICES: { value: DeviceSort; label: string }[] = [
  { value: 'recent', label: 'Recently added' },
  { value: 'name', label: 'Name' },
  { value: 'purchased', label: 'Purchase date' },
  { value: 'warranty', label: 'Warranty ends' },
  { value: 'seen', label: 'Last reported' },
]

export { formatDay, formatMoney } from '@/lib/format'

/** "Lenovo ThinkPad X1" from manufacturer and model, without repeating the maker. */
export function makeAndModel({
  manufacturer,
  model,
}: {
  manufacturer: string | null
  model: string | null
}): string | null {
  if (manufacturer && model) {
    return model.toLowerCase().startsWith(manufacturer.toLowerCase())
      ? model
      : `${manufacturer} ${model}`
  }
  return manufacturer ?? model
}

/** "Windows 11 24H2" */
export function osLabel({ os, osVersion }: { os: string | null; osVersion: string | null }) {
  return [os, osVersion].filter(Boolean).join(' ') || null
}
