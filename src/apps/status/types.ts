/** What the parts of the status app agree on: probes, engine (database, scheduler) and UI. */
import type { MonitorConfig, MonitorType } from './monitor-types'

/** What a single check found. `message` is for the owner and may name hosts; never shown publicly. */
export interface CheckResult {
  ok: boolean
  /** null when nothing was measured, for example after a timeout */
  latencyMs: number | null
  message: string
  details?: CheckDetails
}

/** Extra facts of some protocols. */
export interface CheckDetails {
  /** ISO time the TLS certificate ends */
  certExpiresAt?: string
  /** of the software that answered: Minecraft, Steam, databases, Docker image */
  version?: string
  playersOnline?: number
  playersMax?: number
  /** the text a game server shows in the server list */
  motd?: string
  /** Docker: running, exited, … and healthy, unhealthy, … */
  containerState?: string
  containerHealth?: string
}

/** One protocol. Resolves with `ok: false` for anything the server did wrong; never rejects. */
export type Probe = (
  config: MonitorConfig,
  context: { timeoutMs: number; signal: AbortSignal },
) => Promise<CheckResult>

/** `pending`: not checked yet, or failing but not for as many tries as `retries` allows. */
export type MonitorStatus = 'up' | 'down' | 'pending' | 'maintenance' | 'paused'

export interface MonitorInput {
  name: string
  type: MonitorType
  config: MonitorConfig
  intervalSec: number
  timeoutSec: number
  /** failed checks in a row that are forgiven before it counts as down */
  retries: number
  /** up when the check fails, and the other way round */
  inverted: boolean
  paused: boolean
  /** name of its category; a new one is made when it does not exist */
  section: string | null
  /** whether visitors of the status page see it */
  isPublic: boolean
  /** what visitors see instead of the name */
  publicName: string | null
  notes: string | null
}

/** A category: a heading of the owner's own, here and on the status page. Monitors have its name. */
export interface Section {
  id: number
  name: string
}

/** Everything in its order. `id` null: the monitors without a category, which always come first. */
export type Arrangement = { id: number | null; monitorIds: number[] }[]

/** Secrets in `config` are left out; `secretsSet` names those that are stored. */
export interface Monitor extends MonitorInput {
  id: number
  secretsSet: string[]
  status: MonitorStatus
  lastCheckAt: string | null
  lastChangeAt: string | null
  lastResult: CheckResult | null
  /** share of the time it was up, 0–1; null without data */
  uptime: { day: number | null; week: number | null; month: number | null; quarter: number | null }
  /** the last checks, oldest first */
  recent: Beat[]
  /** `push` only: the secret address to call */
  pushToken?: string
}

export interface Beat {
  at: string
  status: Exclude<MonitorStatus, 'paused'>
  latencyMs: number | null
  message?: string
}

/** One day (UTC) of the history bar. */
export interface DayHistory {
  /** YYYY-MM-DD */
  day: string
  uptime: number | null
  downMinutes: number
}

/** What visitors get of one day of one monitor: every hour of it (UTC). */
export interface PublicDay {
  /** YYYY-MM-DD */
  day: string
  /** always 24 */
  hours: {
    hour: number
    uptime: number | null
    downMinutes: number
    /** the average of the checks that went well */
    latencyMs: number | null
  }[]
}

export type IncidentImpact = 'none' | 'minor' | 'major' | 'critical'
export type IncidentState = 'investigating' | 'identified' | 'monitoring' | 'resolved'

export interface IncidentInput {
  title: string
  impact: IncidentImpact
  state: IncidentState
  message: string
  monitorIds: number[]
}
export interface Incident extends Omit<IncidentInput, 'message'> {
  id: number
  startedAt: string
  resolvedAt: string | null
  /** newest first */
  updates: { at: string; state: IncidentState; message: string }[]
}

export interface MaintenanceInput {
  title: string
  message: string | null
  startsAt: string
  endsAt: string
  monitorIds: number[]
}
export interface Maintenance extends MaintenanceInput {
  id: number
}

/**
 * Everything the public page gets, built field by field from the stored monitors. It never holds a
 * host, port, address, container name, check message, note, config, or anything of a monitor that is
 * not public.
 */
export interface PublicStatus {
  overall: 'operational' | 'degraded' | 'outage' | 'maintenance' | 'unknown'
  updatedAt: string
  sections: {
    name: string | null
    monitors: {
      id: number
      name: string
      status: Exclude<MonitorStatus, 'paused'>
      uptime: number | null
      latencyMs: number | null
      /** 90 days, oldest first */
      history: DayHistory[]
      /** Minecraft and Steam only */
      players?: { online: number; max: number }
    }[]
  }[]
  /** open ones, and those resolved in the last 14 days */
  incidents: (Omit<Incident, 'monitorIds'> & { monitors: string[] })[]
  /** running and coming ones */
  maintenance: (Omit<Maintenance, 'monitorIds'> & { monitors: string[] })[]
}
