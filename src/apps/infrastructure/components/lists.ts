import type { Container, Unit } from '../types'

/** Every word has to appear somewhere in the texts. */
function matches(query: string, ...texts: (string | null)[]): boolean {
  const text = texts.join(' ').toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

export type ContainerFilter = 'all' | 'running' | 'problem' | 'stopped'

export const hasProblem = ({ state, health }: Container) =>
  state === 'restarting' || state === 'dead' || (state === 'running' && health === 'unhealthy')

const isUp = ({ state }: Container) => state === 'running' || state === 'restarting'

const FITS: Record<ContainerFilter, (container: Container) => boolean> = {
  all: () => true,
  running: ({ state }) => state === 'running',
  problem: hasProblem,
  stopped: (container) => !isUp(container) && container.state !== 'paused',
}

export interface ContainerGroup {
  project: string | null
  running: number
  containers: Container[]
}

/** By Compose project: projects with something running first, and running containers first. */
export function groupContainers(
  containers: Container[],
  query: string,
  filter: ContainerFilter,
): ContainerGroup[] {
  const groups = new Map<string | null, Container[]>()
  for (const container of containers) {
    const { name, image, project, ports } = container
    if (!FITS[filter](container) || !matches(query, name, image, project, ...ports)) continue
    groups.set(project, [...(groups.get(project) ?? []), container])
  }
  return [...groups]
    .map(([project, members]) => ({
      project,
      running: members.filter(({ state }) => state === 'running').length,
      containers: members.sort(
        (a, b) => Number(isUp(b)) - Number(isUp(a)) || a.name.localeCompare(b.name),
      ),
    }))
    .sort(
      (a, b) =>
        Number(b.containers.some(isUp)) - Number(a.containers.some(isUp)) ||
        Number(a.project === null) - Number(b.project === null) ||
        (a.project ?? '').localeCompare(b.project ?? ''),
    )
}

export type UnitFilter = 'all' | 'failed' | 'active' | 'inactive' | 'changing'

const ORDER: Record<Unit['active'], number> = {
  failed: 0,
  activating: 1,
  deactivating: 1,
  reloading: 1,
  active: 2,
  inactive: 3,
}

export function filterUnits(
  units: Unit[],
  query: string,
  type: Unit['type'] | 'all',
  filter: UnitFilter,
): Unit[] {
  return units
    .filter(
      (unit) =>
        (type === 'all' || unit.type === type) &&
        (filter === 'all' ||
          (filter === 'changing' ? ORDER[unit.active] === 1 : unit.active === filter)) &&
        matches(query, unit.name, unit.description),
    )
    .sort((a, b) => (ORDER[a.active] ?? 2) - (ORDER[b.active] ?? 2) || a.name.localeCompare(b.name))
}
