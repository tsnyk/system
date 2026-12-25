import type { Arrangement, Monitor, Section } from './types'

/** A category on the overview. `id` null: the monitors without one. */
export interface Group {
  id: number | null
  name: string | null
  monitorIds: number[]
}

/** Every category, empty ones too. Those without a category come first. */
export function groupsOf(
  monitors: Pick<Monitor, 'id' | 'section'>[],
  sections: Section[],
): Group[] {
  return [{ id: null, name: null }, ...sections].map(({ id, name }) => ({
    id,
    name,
    monitorIds: monitors.filter(({ section }) => section === name).map((monitor) => monitor.id),
  }))
}

export const toArrangement = (groups: Group[]): Arrangement =>
  groups.map(({ id, monitorIds }) => ({ id, monitorIds }))

/** Takes the monitor out of its category and puts it at `index` of this one, or of its own. */
export function moveMonitor(
  groups: Group[],
  monitorId: number,
  to: number | null,
  index: number,
): Group[] {
  return groups.map((group) => {
    const rest = group.monitorIds.filter((id) => id !== monitorId)
    if (group.id === to) rest.splice(index, 0, monitorId)
    return { ...group, monitorIds: rest }
  })
}

/** Puts a category in the place of another one. */
export function moveGroup(groups: Group[], id: number, to: number): Group[] {
  const from = groups.findIndex((group) => group.id === id)
  const target = groups.findIndex((group) => group.id === to)
  if (from < 0 || target < 0) return groups
  const moved = groups.filter((group) => group.id !== id)
  moved.splice(target, 0, groups[from])
  return moved
}
