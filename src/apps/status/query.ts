import { MONITOR_TYPES, type MonitorType } from './monitor-types'
import { STATUS } from './labels'
import type { Monitor, MonitorStatus } from './types'

/** What the overview shows, from its address. */
export interface MonitorQuery {
  q: string
  status?: MonitorStatus
  kind?: MonitorType
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

/** Unknown values in a hand-edited address are ignored. */
export function parseMonitorQuery(
  params: Record<string, string | string[] | undefined>,
): MonitorQuery {
  const status = one(params.status)
  const kind = one(params.kind)
  return {
    q: (one(params.q) ?? '').trim().slice(0, 200),
    status: status && Object.hasOwn(STATUS, status) ? (status as MonitorStatus) : undefined,
    kind: MONITOR_TYPES.find((type) => type === kind),
  }
}

export function monitorsHref({ q, status, kind }: Partial<MonitorQuery>): string {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (status) params.set('status', status)
  if (kind) params.set('kind', kind)
  return `/-/status${params.size ? `?${params}` : ''}`
}

/** Every word has to be somewhere in the name, category, notes, host or address. */
export function filterMonitors(monitors: Monitor[], { q, status, kind }: MonitorQuery): Monitor[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return monitors.filter((monitor) => {
    if (status && monitor.status !== status) return false
    if (kind && monitor.type !== kind) return false
    const { name, publicName, section, notes, config } = monitor
    const text = [name, publicName, section, notes, config.host, config.url, config.container]
      .join(' ')
      .toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

/** In the order in which the categories first appear; monitors without one come first. */
export function bySection<T extends { section: string | null }>(
  monitors: T[],
): { name: string | null; monitors: T[] }[] {
  const names = [...new Set(monitors.map(({ section }) => section))]
  names.sort((a, b) => Number(a !== null) - Number(b !== null))
  return names.map((name) => ({
    name,
    monitors: monitors.filter(({ section }) => section === name),
  }))
}
