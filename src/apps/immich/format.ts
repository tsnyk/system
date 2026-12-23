import type { Exif } from './types'

/** Shared by server and browser. Dates are shown in English, like the rest of the system. */

const monthFormat = new Intl.DateTimeFormat('en', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayFormat = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const dateTimeFormat = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})
const shortDate = new Intl.DateTimeFormat('en', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "2024-01-01" (a time bucket) → "January 2024". */
export function monthLabel(timeBucket: string): string {
  const date = new Date(`${timeBucket.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? timeBucket : monthFormat.format(date)
}

/**
 * The local day a photo was taken, as "YYYY-MM-DD", from its UTC time and the offset of the place
 * it was taken in.
 */
export function localDay(fileCreatedAt: string, offsetHours: number): string {
  // Immich leaves out the "Z" in a time bucket; without it the browser would read its own time zone.
  const utc = /(Z|[+-]\d{2}:?\d{2})$/.test(fileCreatedAt) ? fileCreatedAt : `${fileCreatedAt}Z`
  const ms = new Date(utc).getTime() + (Number.isFinite(offsetHours) ? offsetHours : 0) * 3_600_000
  return Number.isNaN(ms) ? fileCreatedAt.slice(0, 10) : new Date(ms).toISOString().slice(0, 10)
}

export function dayLabel(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? day : dayFormat.format(date)
}

/** Immich's localDateTime is the wall-clock time where the photo was taken, written as UTC. */
export function localDateTimeLabel(localDateTime: string): string {
  const date = new Date(localDateTime)
  return Number.isNaN(date.getTime()) ? localDateTime : dateTimeFormat.format(date)
}

export function shortDateLabel(iso: string | undefined | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : shortDate.format(date)
}

export function dateRange(start?: string, end?: string): string | null {
  const from = shortDateLabel(start)
  const to = shortDateLabel(end)
  if (!from || !to) return from ?? to
  return from === to ? from : `${from} – ${to}`
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${UNITS[unit]}`
}

/** Milliseconds → "0:42" or "1:02:03". */
export function formatDuration(ms: number | null | undefined): string | null {
  if (!ms || ms <= 0) return null
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

export function formatCount(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en')} ${count === 1 ? one : many}`
}

/** "Sony ILCE-7M3", without the make twice when the model repeats it. */
export function cameraLabel(exif: Exif | undefined): string | null {
  const make = exif?.make?.trim()
  const model = exif?.model?.trim()
  if (!make && !model) return null
  if (make && model && model.toLowerCase().startsWith(make.toLowerCase())) return model
  return [make, model].filter(Boolean).join(' ')
}

/** "ƒ/1.8 · 1/250 · 4.2 mm · ISO 100", from what is known. */
export function exposureLabel(exif: Exif | undefined): string | null {
  if (!exif) return null
  const parts = [
    exif.fNumber ? `ƒ/${round(exif.fNumber)}` : null,
    exif.exposureTime ? `${exif.exposureTime} s` : null,
    exif.focalLength ? `${round(exif.focalLength)} mm` : null,
    exif.iso ? `ISO ${exif.iso}` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

export function placeLabel(exif: Exif | undefined): string | null {
  const parts = [exif?.city, exif?.state, exif?.country].filter((part): part is string =>
    Boolean(part?.trim()),
  )
  return parts.length ? [...new Set(parts)].join(', ') : null
}

const round = (value: number) => (Math.round(value * 10) / 10).toString()

export function personName(name: string | null | undefined): string {
  return name?.trim() || 'Unnamed person'
}
