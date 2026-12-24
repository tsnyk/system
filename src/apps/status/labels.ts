import { MONITOR_KINDS, MONITOR_TYPES, type MonitorType } from './monitor-types'
import type {
  IncidentImpact,
  IncidentState,
  Maintenance,
  MonitorStatus,
  PublicStatus,
} from './types'

export type Tone =
  'success-light' | 'destructive-light' | 'warning-light' | 'info-light' | 'secondary'

export const STATUS: Record<MonitorStatus, { label: string; tone: Tone }> = {
  up: { label: 'Up', tone: 'success-light' },
  down: { label: 'Down', tone: 'destructive-light' },
  pending: { label: 'Pending', tone: 'warning-light' },
  maintenance: { label: 'Maintenance', tone: 'info-light' },
  paused: { label: 'Paused', tone: 'secondary' },
}

export const OVERALL: Record<PublicStatus['overall'], { title: string; tone: Tone }> = {
  operational: { title: 'Everything is working', tone: 'success-light' },
  degraded: { title: 'Some things are not working', tone: 'warning-light' },
  outage: { title: 'There is a major problem', tone: 'destructive-light' },
  maintenance: { title: 'Maintenance is going on', tone: 'info-light' },
  unknown: { title: 'Not checked yet', tone: 'secondary' },
}

export const IMPACT: Record<IncidentImpact, { label: string; tone: Tone }> = {
  none: { label: 'No impact', tone: 'secondary' },
  minor: { label: 'Minor', tone: 'warning-light' },
  major: { label: 'Major', tone: 'destructive-light' },
  critical: { label: 'Critical', tone: 'destructive-light' },
}

export const INCIDENT_STATE: Record<IncidentState, string> = {
  investigating: 'Investigating',
  identified: 'Cause found',
  monitoring: 'Watching the fix',
  resolved: 'Resolved',
}

export const choicesOf = <K extends string>(labels: Record<K, string | { label: string }>) =>
  (Object.entries(labels) as [K, string | { label: string }][]).map(([value, label]) => ({
    value,
    label: typeof label === 'string' ? label : label.label,
  }))

/** Every kind under its heading, for the form and the filter. */
export const KIND_GROUPS = [...new Set(MONITOR_TYPES.map((type) => MONITOR_KINDS[type].group))].map(
  (label) => ({
    label,
    types: MONITOR_TYPES.filter((type) => MONITOR_KINDS[type].group === label),
  }),
)

export const kindLabel = (type: MonitorType) => MONITOR_KINDS[type].label

/** 0.99953 → "99.95%". Never rounded up to 100%: a short failure stays visible. */
export function formatShare(share: number | null): string {
  if (share === null) return 'no data'
  const percent = Math.floor(share * 10_000) / 100
  return `${Number.isInteger(percent) ? percent : percent.toFixed(2)}%`
}

export function formatLatency(ms: number | null): string {
  if (ms === null) return '–'
  return ms < 10
    ? `${Number(ms.toFixed(1))} ms`
    : ms < 10_000
      ? `${Math.round(ms)} ms`
      : `${(ms / 1000).toFixed(1)} s`
}

export function formatMinutes(minutes: number): string {
  if (minutes < 1) return minutes > 0 ? 'less than a minute' : '0 minutes'
  const rounded = Math.round(minutes)
  if (rounded < 60) return `${rounded} minute${rounded === 1 ? '' : 's'}`
  const rest = rounded % 60
  return `${Math.floor(rounded / 60)} h${rest ? ` ${rest} min` : ''}`
}

export const isRunning = (window: Pick<Maintenance, 'startsAt' | 'endsAt'>, now = Date.now()) =>
  Date.parse(window.startsAt) <= now && now < Date.parse(window.endsAt)
