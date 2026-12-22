import type { Container, Drive, Unit } from './types'

/** Shown wherever the machine gives no value: never a made-up 0. */
export const NOT_REPORTED = 'not reported'

type Maybe = number | null | undefined
const missing = (value: Maybe): value is null | undefined =>
  value == null || !Number.isFinite(value)

function scaled(bytes: number, base: 1000 | 1024): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let value = bytes
  let unit = 0
  // 999.5 would be printed as "1000 KB".
  while (Math.abs(value) >= base - 0.5 && unit < units.length - 1) {
    value /= base
    unit++
  }
  return `${unit === 0 || value >= 99.95 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** Disks, images and traffic, counted like on a drive's label: 2 TB = 2,000,000,000,000 bytes. */
export function formatSize(bytes: Maybe): string {
  return missing(bytes) ? NOT_REPORTED : scaled(bytes, 1000)
}
/** Memory, counted in steps of 1,024 like on a memory module's label. */
export function formatMemory(bytes: Maybe): string {
  return missing(bytes) ? NOT_REPORTED : scaled(bytes, 1024)
}
export function formatRate(bytesPerSecond: Maybe): string {
  return missing(bytesPerSecond) ? NOT_REPORTED : `${scaled(bytesPerSecond, 1000)}/s`
}
export function formatPercent(value: Maybe, digits = 0): string {
  return missing(value) ? NOT_REPORTED : `${value.toFixed(digits)}%`
}
export function formatCelsius(value: Maybe): string {
  return missing(value) ? NOT_REPORTED : `${Math.round(value)} °C`
}
export function formatClock(megahertz: Maybe): string {
  return missing(megahertz) ? NOT_REPORTED : `${(megahertz / 1000).toFixed(2)} GHz`
}

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`

/** The two largest units: "2 years 3 months", "4 days", "12 minutes". */
function duration(seconds: number, units: [string, number][]): string {
  const first = units.findIndex(([, size]) => seconds >= size)
  if (first === -1) {
    const smallest = units.at(-1)![0]
    return `less than ${smallest === 'hour' ? 'an' : 'a'} ${smallest}`
  }
  const [name, size] = units[first]
  const count = Math.floor(seconds / size)
  const next = units[first + 1]
  const rest = next ? Math.floor((seconds - count * size) / next[1]) : 0
  return rest > 0 ? `${plural(count, name)} ${plural(rest, next[0])}` : plural(count, name)
}

const HOUR = 3600
const DAY = 24 * HOUR
const YEAR = 365.25 * DAY

export function formatUptime(seconds: Maybe): string {
  if (missing(seconds)) return NOT_REPORTED
  return duration(seconds, [
    ['day', DAY],
    ['hour', HOUR],
    ['minute', 60],
  ])
}
export function formatPowerOn(hours: Maybe): string {
  if (missing(hours)) return NOT_REPORTED
  return duration(hours * HOUR, [
    ['year', YEAR],
    ['month', YEAR / 12],
    ['day', DAY],
    ['hour', HOUR],
  ])
}
export function formatAge(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  if (seconds < 1) return 'just now'
  const units: [string, number][] = [
    ['day', DAY],
    ['hour', HOUR],
    ['minute', 60],
    ['second', 1],
  ]
  const [name, size] = units.find(([, unit]) => seconds >= unit)!
  return `${plural(Math.floor(seconds / size), name)} ago`
}

/** How serious a value is; `label` says it in words, so colour is never the only sign. */
export interface Level {
  tone: 'normal' | 'warning' | 'critical'
  label: string | null
}
const NORMAL: Level = { tone: 'normal', label: null }

export const FILLING_PERCENT = 80
export const FULL_PERCENT = 90

export function fullness(percent: Maybe): Level {
  if (missing(percent) || percent < FILLING_PERCENT) return NORMAL
  return percent >= FULL_PERCENT
    ? { tone: 'critical', label: 'Nearly full' }
    : { tone: 'warning', label: 'Filling up' }
}

/** Some sensors report nonsense limits such as 0 or 65,261 °C. */
export const plausibleLimit = (critical: Maybe): number | null =>
  missing(critical) || critical <= 30 || critical > 150 ? null : critical

function heat(celsius: Maybe, warm: number, hot: number): Level {
  if (missing(celsius) || celsius < warm) return NORMAL
  return celsius >= hot ? { tone: 'critical', label: 'Hot' } : { tone: 'warning', label: 'Warm' }
}
/** Warm from 20° below the sensor's own limit, hot from 5° below it. */
export function sensorHeat(celsius: Maybe, critical: Maybe = null): Level {
  const limit = plausibleLimit(critical) ?? 95
  return heat(celsius, limit - 20, limit - 5)
}
/** Hard disks stand less heat than chips. */
export function driveHeat(celsius: Maybe, kind: Drive['kind']): Level {
  return kind === 'hdd' ? heat(celsius, 45, 55) : heat(celsius, 60, 70)
}

const STATE_LABELS: Record<Container['state'], string> = {
  running: 'Running',
  exited: 'Stopped',
  paused: 'Paused',
  restarting: 'Restarting',
  created: 'Never started',
  removing: 'Being removed',
  dead: 'Dead',
}
export const containerStateLabel = (state: Container['state']) => STATE_LABELS[state] ?? state

export function unitStateLabel({ active, sub }: Pick<Unit, 'active' | 'sub'>): string {
  switch (active) {
    case 'failed':
      return 'Failed'
    case 'activating':
      return sub === 'auto-restart' ? 'Restarting' : 'Starting'
    case 'deactivating':
      return 'Stopping'
    case 'reloading':
      return 'Reloading'
    case 'inactive':
      return 'Not running'
    case 'active':
      if (sub === 'running') return 'Running'
      if (sub === 'exited') return 'Done'
      if (sub === 'waiting' || sub === 'listening') return 'Waiting'
      return 'Active'
    default:
      return active
  }
}
