import type {
  Beat,
  DayHistory,
  Incident,
  IncidentInput,
  IncidentState,
  Maintenance,
  MaintenanceInput,
  Monitor,
  MonitorInput,
  PublicStatus,
} from './types'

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

const todo = (): never => {
  throw new Error('Not built yet')
}

export async function listMonitors(): Promise<Monitor[]> {
  return []
}
export async function getMonitor(_id: number): Promise<Monitor | null> {
  return null
}
export async function createMonitor(_input: NewMonitor): Promise<Monitor> {
  return todo()
}
/**
 * Only what is in the patch changes, but `config` is replaced as a whole. A secret left out of it
 * is kept, an empty one is removed. Another host or address needs the secrets again.
 */
export async function updateMonitor(
  _id: number,
  _patch: Partial<MonitorInput>,
): Promise<Monitor | null> {
  return todo()
}
export async function deleteMonitor(_id: number): Promise<boolean> {
  return todo()
}
/** Checks now and waits for the result. A paused monitor is refused. */
export async function checkNow(_id: number): Promise<Monitor | null> {
  return todo()
}
/** `days`: the last 1 to 365 days, oldest first. `beats`: the checks of the last 24 hours. */
export async function getHistory(
  _id: number,
  _options: { days: number },
): Promise<{ days: DayHistory[]; beats: Beat[] } | null> {
  return null
}

/** Newest first. */
export async function listIncidents(): Promise<Incident[]> {
  return []
}
export async function createIncident(_input: IncidentInput): Promise<Incident> {
  return todo()
}
export async function updateIncident(_id: number, _patch: IncidentPatch): Promise<Incident | null> {
  return todo()
}
/** Also moves the incident to `state`; `resolved` closes it, any other state opens it again. */
export async function addIncidentUpdate(
  _id: number,
  _update: IncidentUpdate,
): Promise<Incident | null> {
  return todo()
}
export async function deleteIncident(_id: number): Promise<boolean> {
  return todo()
}

/** The latest start first. */
export async function listMaintenance(): Promise<Maintenance[]> {
  return []
}
export async function createMaintenance(_input: MaintenanceInput): Promise<Maintenance> {
  return todo()
}
export async function updateMaintenance(
  _id: number,
  _patch: Partial<MaintenanceInput>,
): Promise<Maintenance | null> {
  return todo()
}
export async function deleteMaintenance(_id: number): Promise<boolean> {
  return todo()
}

/** For visitors. Remembered for a few seconds, so that they cannot load the database. */
export async function getPublicStatus(): Promise<PublicStatus> {
  return {
    overall: 'unknown',
    updatedAt: new Date().toISOString(),
    sections: [],
    incidents: [],
    maintenance: [],
  }
}
