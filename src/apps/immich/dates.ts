/** Dates of photos: a time on the clock, and the time zone the clock was in. */

/** Minutes the zone is ahead of UTC at this moment. Null for a zone that does not exist. */
export function zoneOffset(zone: string, at: number): number | null {
  const fixed = /^UTC(?:([+-])(\d{1,2})(?::?(\d{2}))?)?$/.exec(zone)
  if (fixed) {
    const minutes = Number(fixed[2] ?? 0) * 60 + Number(fixed[3] ?? 0)
    return minutes > 14 * 60 ? null : fixed[1] === '-' ? -minutes : minutes
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).formatToParts(at)
    const of = (type: string) => Number(parts.find((part) => part.type === type)?.value)
    const wall = Date.UTC(
      of('year'),
      of('month') - 1,
      of('day'),
      of('hour'),
      of('minute'),
      of('second'),
    )
    return Math.round((wall - Math.floor(at / 1000) * 1000) / 60_000)
  } catch {
    return null
  }
}

/** "2024-05-01T10:00" in Asia/Bangkok → "2024-05-01T10:00:00.000+07:00". */
export function zonedTime(local: string, zone: string): string | null {
  const wall = Date.parse(`${local}Z`)
  if (Number.isNaN(wall)) return null
  const first = zoneOffset(zone, wall)
  if (first === null) return null
  // Asked again at the real moment: the first guess can be on the other side of a clock change.
  const offset = zoneOffset(zone, wall - first * 60_000) ?? first
  const sign = offset < 0 ? '-' : '+'
  const pad = (value: number) => String(value).padStart(2, '0')
  const size = Math.abs(offset)
  return `${new Date(wall).toISOString().slice(0, -1)}${sign}${pad(Math.floor(size / 60))}:${pad(size % 60)}`
}

export type DateChange =
  { local: string; timeZone: string } | { shiftMinutes: number; timeZone?: string }

/** What Immich wants to hear for a change of date. */
export function shiftedOrSet(change: DateChange): Record<string, string | number> | null {
  if ('local' in change) {
    const dateTimeOriginal = zonedTime(change.local, change.timeZone)
    return dateTimeOriginal ? { dateTimeOriginal, timeZone: change.timeZone } : null
  }
  return {
    ...(change.shiftMinutes ? { dateTimeRelative: change.shiftMinutes } : {}),
    ...(change.timeZone ? { timeZone: change.timeZone } : {}),
  }
}

/** The zones of this browser or server, for a list of suggestions. */
export function timeZones(): string[] {
  return ['UTC', ...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC')]
}

/** "13.7563, 100.5018" → numbers, when both are on the globe. */
export function parseCoordinates(text: string): { latitude: number; longitude: number } | null {
  const match = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(text)
  if (!match) return null
  const latitude = Number(match[1])
  const longitude = Number(match[2])
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
}
