import { encryptSecret } from '@/lib/secret-box'

import { hasCycle, parseMonitorIds, resolveConfig } from './config'
import { IncidentsRepo, MaintenanceRepo } from './db/incidents'
import type { MonitorChange, StoredMonitor } from './db/monitors'
import { getStatusPool } from './db/pool'
import { check, monitorsRepo } from './engine'
import { StatusInputError } from './errors'
import type { MonitorConfig, MonitorType } from './monitor-types'
import { buildPublicStatus, isShown } from './public'
import { newPushToken } from './push'
import {
  arrangementSchema,
  historyDaysSchema,
  idSchema,
  incidentCreateSchema,
  incidentPatchSchema,
  incidentUpdateSchema,
  maintenanceCreateSchema,
  maintenancePatchSchema,
  monitorCreateSchema,
  monitorPatchSchema,
  sectionNameSchema,
} from './schema'
import type {
  Arrangement,
  Beat,
  DayHistory,
  Incident,
  IncidentInput,
  IncidentState,
  Maintenance,
  MaintenanceInput,
  Monitor,
  MonitorInput,
  PublicDay,
  PublicStatus,
  Section,
} from './types'
import { BEAT_DAYS, fillDays } from './uptime'

/**
 * Server only. Everything the pages, the actions and the API do with monitors.
 *
 * What does not exist is `null` (or `false` for a delete). Input that is refused throws a ZodError,
 * or a StatusInputError.
 */

/** What may be left out has a default; `name`, `type` and `config` are always needed. */
export type NewMonitor = Pick<MonitorInput, 'name' | 'type' | 'config'> & Partial<MonitorInput>
export type IncidentPatch = Partial<Pick<IncidentInput, 'title' | 'impact' | 'monitorIds'>>
export type IncidentUpdate = { state: IncidentState; message: string }

const incidents = new IncidentsRepo(getStatusPool)
const maintenance = new MaintenanceRepo(getStatusPool)

// ------------------------------------------------------------------ monitors

export async function listMonitors(): Promise<Monitor[]> {
  return monitorsRepo.list()
}

export async function getMonitor(id: number): Promise<Monitor | null> {
  return monitorsRepo.get(idSchema.parse(id))
}

export async function createMonitor(input: NewMonitor): Promise<Monitor> {
  const { config, ...fields } = monitorCreateSchema.parse(input)
  checkTimes(fields)
  const resolved = resolveConfig(fields.type, config)
  if (fields.type === 'group') await checkGroup(null, resolved.config)
  const id = await monitorsRepo.create({
    ...fields,
    config: resolved.config,
    secrets: encryptAll(resolved.secrets),
    push: fields.type === 'push' ? newPushToken() : null,
  })
  return (await changed(monitorsRepo.get(id)))!
}

/**
 * Only what is in the patch changes, but `config` is replaced as a whole. A secret left out of it
 * is kept, an empty one is removed. Another host or address needs the secrets again.
 */
export async function updateMonitor(
  id: number,
  patch: Partial<MonitorInput>,
): Promise<Monitor | null> {
  const monitorId = idSchema.parse(id)
  const { config, ...fields } = monitorPatchSchema.parse(patch)
  const found = await monitorsRepo.update(monitorId, async (stored) => {
    checkTimes({ ...stored, ...withoutUndefined(fields) })
    const type = fields.type ?? stored.type
    if (type !== stored.type && !config) {
      throw new StatusInputError('Another type needs its own settings', 'config')
    }
    return {
      ...fields,
      ...(config ? await changeConfig(monitorId, type, config, stored) : {}),
      ...(type === stored.type ? {} : { push: type === 'push' ? newPushToken() : null }),
    }
  })
  return found ? changed(monitorsRepo.get(monitorId)) : null
}

async function changeConfig(
  id: number,
  type: MonitorType,
  input: Record<string, unknown>,
  stored: StoredMonitor,
): Promise<MonitorChange> {
  const { config, secrets, keep } = resolveConfig(type, input, {
    type: stored.type,
    config: stored.config,
    secretsSet: Object.keys(stored.secrets),
  })
  if (type === 'group') await checkGroup(id, config)
  // The form sends the settings along with every change; the same ones are no change.
  const same =
    type === stored.type &&
    Object.keys(secrets).length === 0 &&
    keep.length === Object.keys(stored.secrets).length &&
    sorted(config) === sorted(stored.config)
  if (same) return {}
  return {
    config,
    secrets: {
      ...Object.fromEntries(keep.map((name) => [name, stored.secrets[name]])),
      ...encryptAll(secrets),
    },
  }
}

const sorted = (config: MonitorConfig) => JSON.stringify(Object.entries(config).sort())
const withoutUndefined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T
const encryptAll = (secrets: Record<string, string>) =>
  Object.fromEntries(Object.entries(secrets).map(([name, value]) => [name, encryptSecret(value)]))

function checkTimes({ intervalSec, timeoutSec }: { intervalSec: number; timeoutSec: number }) {
  if (timeoutSec >= intervalSec) {
    throw new StatusInputError('Timeout: must be shorter than the interval', 'timeoutSec')
  }
}

async function checkGroup(id: number | null, config: MonitorConfig) {
  const field = 'config.monitorIds'
  const members = parseMonitorIds(config.monitorIds)
  if (members.length === 0) throw new StatusInputError('Monitors: choose at least one', field)
  const existing = await monitorsRepo.existing(members)
  const missing = members.filter((member) => !existing.includes(member))
  if (missing.length > 0) {
    throw new StatusInputError(`Monitors: ${missing.join(', ')} does not exist`, field)
  }
  if (id === null) return
  const groups = new Map(
    (await monitorsRepo.groups()).map((group) => [group.id, parseMonitorIds(group.members)]),
  )
  if (hasCycle(id, members, groups)) {
    throw new StatusInputError('Monitors: a group cannot be inside itself', field)
  }
}

export async function deleteMonitor(id: number): Promise<boolean> {
  return changed(monitorsRepo.delete(idSchema.parse(id)))
}

/** Checks now and waits for the result. A paused monitor is refused. */
export async function checkNow(id: number): Promise<Monitor | null> {
  const monitorId = idSchema.parse(id)
  const monitor = await monitorsRepo.get(monitorId)
  if (!monitor) return null
  if (monitor.paused) throw new StatusInputError('This monitor is paused')
  await check(monitorId)
  return changed(monitorsRepo.get(monitorId))
}

/**
 * `days`: the last 1 to 365 days, oldest first. `beats`: the checks of the last 24 hours, at most
 * the newest 1500.
 */
export async function getHistory(
  id: number,
  options: { days: number },
): Promise<{ days: DayHistory[]; beats: Beat[] } | null> {
  const monitorId = idSchema.parse(id)
  const days = historyDaysSchema.parse(options.days)
  if ((await monitorsRepo.existing([monitorId])).length === 0) return null
  const [totals, beats] = await Promise.all([
    monitorsRepo.days([monitorId], days),
    monitorsRepo.beats(monitorId),
  ])
  return { days: fillDays(totals.get(monitorId) ?? [], days, Date.now()), beats }
}

// ------------------------------------------------------------------ categories

/** In the order of the owner. */
export async function listSections(): Promise<Section[]> {
  return monitorsRepo.sections()
}

const sectionTaken = () =>
  new StatusInputError('There is already a category with this name', 'name')

export async function createSection(name: string): Promise<Section> {
  const section = await changed(monitorsRepo.createSection(sectionNameSchema.parse(name)))
  if (!section) throw sectionTaken()
  return section
}

export async function renameSection(id: number, name: string): Promise<Section | null> {
  const section = await changed(
    monitorsRepo.renameSection(idSchema.parse(id), sectionNameSchema.parse(name)),
  )
  if (section === 'taken') throw sectionTaken()
  return section
}

/** Its monitors stay, without a category. */
export async function deleteSection(id: number): Promise<boolean> {
  return changed(monitorsRepo.deleteSection(idSchema.parse(id)))
}

/** Puts categories and monitors in this order, and each monitor in the category it is listed in. */
export async function arrange(groups: Arrangement): Promise<void> {
  await changed(monitorsRepo.arrange(arrangementSchema.parse(groups)))
}

// ------------------------------------------------------------------ incidents

/** Newest first. */
export async function listIncidents(): Promise<Incident[]> {
  return incidents.list()
}

export async function createIncident(input: IncidentInput): Promise<Incident> {
  const incident = incidentCreateSchema.parse(input)
  await checkMonitors(incident.monitorIds)
  const id = await incidents.create(incident)
  return (await changed(incidents.get(id)))!
}

export async function updateIncident(id: number, patch: IncidentPatch): Promise<Incident | null> {
  const incidentId = idSchema.parse(id)
  const changes = incidentPatchSchema.parse(patch)
  const stored = await incidents.get(incidentId)
  if (!stored) return null
  await checkMonitors(changes.monitorIds ?? [], stored.monitorIds)
  await incidents.update(incidentId, changes)
  return changed(incidents.get(incidentId))
}

/** Also moves the incident to `state`; `resolved` closes it, any other state opens it again. */
export async function addIncidentUpdate(
  id: number,
  update: IncidentUpdate,
): Promise<Incident | null> {
  const incidentId = idSchema.parse(id)
  const { state, message } = incidentUpdateSchema.parse(update)
  const found = await incidents.addUpdate(incidentId, state, message)
  return found ? changed(incidents.get(incidentId)) : null
}

export async function deleteIncident(id: number): Promise<boolean> {
  return changed(incidents.delete(idSchema.parse(id)))
}

// ------------------------------------------------------------------ maintenance

/** The latest start first. */
export async function listMaintenance(): Promise<Maintenance[]> {
  return maintenance.list()
}

export async function createMaintenance(input: MaintenanceInput): Promise<Maintenance> {
  const window = maintenanceCreateSchema.parse(input)
  checkWindow(window)
  await checkMonitors(window.monitorIds)
  const id = await maintenance.create(window)
  return (await changed(maintenance.get(id)))!
}

export async function updateMaintenance(
  id: number,
  patch: Partial<MaintenanceInput>,
): Promise<Maintenance | null> {
  const maintenanceId = idSchema.parse(id)
  const changes = withoutUndefined(maintenancePatchSchema.parse(patch))
  const stored = await maintenance.get(maintenanceId)
  if (!stored) return null
  const window = { ...stored, ...changes }
  checkWindow(window)
  await checkMonitors(window.monitorIds, stored.monitorIds)
  await maintenance.replace(maintenanceId, window)
  return changed(maintenance.get(maintenanceId))
}

export async function deleteMaintenance(id: number): Promise<boolean> {
  return changed(maintenance.delete(idSchema.parse(id)))
}

function checkWindow({ startsAt, endsAt }: Pick<MaintenanceInput, 'startsAt' | 'endsAt'>) {
  if (Date.parse(endsAt) <= Date.parse(startsAt)) {
    throw new StatusInputError('End: must be after the start', 'endsAt')
  }
}

/** `known`: ids that are stored already, perhaps of monitors that were deleted since. */
async function checkMonitors(ids: number[], known: number[] = []) {
  const existing = await monitorsRepo.existing(ids)
  const missing = ids.filter((id) => !existing.includes(id) && !known.includes(id))
  if (missing.length > 0) {
    throw new StatusInputError(`Monitors: ${missing.join(', ')} does not exist`, 'monitorIds')
  }
}

// ------------------------------------------------------------------ public

const PUBLIC_CACHE_MS = 10_000
let remembered: { until: number; status: Promise<PublicStatus> } | undefined

/** After a change the owner sees it on the public page at once. */
function changed<T>(result: Promise<T>): Promise<T> {
  return result.finally(() => {
    remembered = undefined
    rememberedDays.clear()
  })
}

/** For visitors. Remembered for a few seconds, so that they cannot load the database. */
export async function getPublicStatus(): Promise<PublicStatus> {
  if (!remembered || remembered.until <= Date.now()) {
    const entry = { until: Date.now() + PUBLIC_CACHE_MS, status: readPublicStatus() }
    remembered = entry
    // Not remembered, but visitors still cause no more than one attempt a second.
    entry.status.catch(() => (entry.until = Math.min(entry.until, Date.now() + 1_000)))
  }
  return remembered.status
}

const MAX_PUBLIC_DAYS = 500
const rememberedDays = new Map<string, { until: number; day: Promise<PublicDay> }>()

/**
 * The hours of one day, for visitors. Null when the day is not one of those with hours, or when the
 * status page does not show the monitor: whether there is a hidden one must not be told.
 */
export async function getPublicDay(id: number, day: string): Promise<PublicDay | null> {
  if (!fillDays([], BEAT_DAYS, Date.now()).some((known) => known.day === day)) return null
  // Asked every time, so what is remembered below never outlives the monitor being shown. Asking
  // for a hidden monitor also costs no query of its own.
  const { sections } = await getPublicStatus()
  if (!sections.some(({ monitors }) => monitors.some((monitor) => monitor.id === id))) return null

  const now = Date.now()
  const key = `${id} ${day}`
  const known = rememberedDays.get(key)
  if (known && known.until > now) return known.day
  rememberedDays.delete(key)
  for (const [old, { until }] of rememberedDays) {
    // The oldest come first.
    if (until > now && rememberedDays.size < MAX_PUBLIC_DAYS) break
    rememberedDays.delete(old)
  }
  const entry = {
    until: now + PUBLIC_CACHE_MS,
    day: monitorsRepo.hours(id, day).then((hours) => ({ day, hours })),
  }
  rememberedDays.set(key, entry)
  entry.day.catch(() => (entry.until = Math.min(entry.until, Date.now() + 1_000)))
  return entry.day
}

async function readPublicStatus(): Promise<PublicStatus> {
  const monitors = await monitorsRepo.list()
  const [days, allIncidents, allMaintenance] = await Promise.all([
    monitorsRepo.days(
      monitors.filter(isShown).map((monitor) => monitor.id),
      90,
    ),
    incidents.list(),
    maintenance.list(),
  ])
  return buildPublicStatus({
    monitors,
    days,
    incidents: allIncidents,
    maintenance: allMaintenance,
    now: Date.now(),
  })
}
