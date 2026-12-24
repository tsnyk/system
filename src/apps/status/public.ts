import type { MonitorType } from './monitor-types'
import type {
  Incident,
  IncidentImpact,
  Maintenance,
  Monitor,
  MonitorStatus,
  PublicStatus,
} from './types'
import { fillDays, type DayTotals } from './uptime'

const HISTORY_DAYS = 90
const RESOLVED_DAYS = 14
const DAY_MS = 86_400_000
const GAMES: readonly MonitorType[] = ['minecraft', 'minecraft_bedrock', 'steam']

/** A paused monitor has nothing to show. */
export const isShown = (monitor: Monitor) => monitor.isPublic && monitor.status !== 'paused'

/**
 * What visitors get. Every value is named here on purpose: spreading a stored object would let the
 * next new column out.
 */
export function buildPublicStatus({
  monitors,
  days,
  incidents,
  maintenance,
  now,
}: {
  monitors: Monitor[]
  days: Map<number, DayTotals[]>
  incidents: Incident[]
  maintenance: Maintenance[]
  now: number
}): PublicStatus {
  const names = new Map(
    monitors.filter((monitor) => monitor.isPublic).map((monitor) => [monitor.id, nameOf(monitor)]),
  )
  /** Null when it is only about monitors that visitors do not know of. */
  const publicNames = (ids: number[]) => {
    const known = ids.flatMap((id) => names.get(id) ?? [])
    return ids.length > 0 && known.length === 0 ? null : known
  }

  const sections: PublicStatus['sections'] = []
  for (const monitor of monitors.filter(isShown)) {
    let section = sections.find(({ name }) => name === monitor.section)
    if (!section) sections.push((section = { name: monitor.section, monitors: [] }))
    section.monitors.push(toPublic(monitor, days.get(monitor.id) ?? [], now))
  }

  const shownIncidents = incidents.flatMap((incident) => {
    const affected = publicNames(incident.monitorIds)
    const recent =
      !incident.resolvedAt || Date.parse(incident.resolvedAt) > now - RESOLVED_DAYS * DAY_MS
    if (!affected || !recent) return []
    return {
      id: incident.id,
      title: incident.title,
      impact: incident.impact,
      state: incident.state,
      startedAt: incident.startedAt,
      resolvedAt: incident.resolvedAt,
      updates: incident.updates.map(({ at, state, message }) => ({ at, state, message })),
      monitors: affected,
    }
  })
  const shownMaintenance = maintenance
    .flatMap((window) => {
      const affected = publicNames(window.monitorIds)
      if (!affected || Date.parse(window.endsAt) <= now) return []
      return {
        id: window.id,
        title: window.title,
        message: window.message,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        monitors: affected,
      }
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))

  return {
    overall: overallOf(
      sections.flatMap((section) => section.monitors.map((monitor) => monitor.status)),
      shownIncidents.filter((incident) => !incident.resolvedAt).map((incident) => incident.impact),
    ),
    updatedAt: new Date(now).toISOString(),
    sections,
    incidents: shownIncidents,
    maintenance: shownMaintenance,
  }
}

const nameOf = (monitor: Monitor) => monitor.publicName ?? monitor.name

function toPublic(
  monitor: Monitor,
  days: DayTotals[],
  now: number,
): PublicStatus['sections'][number]['monitors'][number] {
  const status = monitor.status === 'paused' ? 'pending' : monitor.status
  const details = monitor.lastResult?.details
  const { playersOnline: online, playersMax: max } = details ?? {}
  return {
    id: monitor.id,
    name: nameOf(monitor),
    status,
    uptime: monitor.uptime.quarter,
    latencyMs: status === 'up' ? (monitor.recent.at(-1)?.latencyMs ?? null) : null,
    history: fillDays(days, HISTORY_DAYS, now),
    ...(GAMES.includes(monitor.type) &&
    status === 'up' &&
    typeof online === 'number' &&
    typeof max === 'number'
      ? { players: { online, max } }
      : {}),
  }
}

/** An open incident counts too: the owner knows of things that no check sees. */
export function overallOf(
  statuses: MonitorStatus[],
  openImpacts: IncidentImpact[] = [],
): PublicStatus['overall'] {
  const has = (status: MonitorStatus) => statuses.includes(status)
  if (openImpacts.includes('critical')) return 'outage'
  if (has('down')) return has('up') || has('pending') ? 'degraded' : 'outage'
  if (openImpacts.includes('major') || openImpacts.includes('minor')) return 'degraded'
  if (has('maintenance')) return 'maintenance'
  return has('up') ? 'operational' : 'unknown'
}
