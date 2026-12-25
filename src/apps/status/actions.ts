'use server'

import { revalidatePath } from 'next/cache'
import { ZodError } from 'zod'

import { getSession } from '@/auth/session'

import { StatusInputError } from './errors'
import * as service from './service'
import type {
  Arrangement,
  Incident,
  IncidentInput,
  Maintenance,
  MaintenanceInput,
  Monitor,
  MonitorInput,
  Section,
} from './types'

/** `field` names the input, and for a setting of the monitor `config.<name>`. */
export type StatusActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string; field?: string }

async function statusAction<T>(
  run: () => Promise<T | null>,
  { refresh = true } = {},
): Promise<StatusActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const data = await run()
    if (data === null) return { ok: false, error: 'This no longer exists.' }
    if (refresh) revalidatePath('/-/status', 'layout')
    return { ok: true, data }
  } catch (error) {
    if (error instanceof StatusInputError) {
      return { ok: false, error: error.message, field: error.field }
    }
    if (error instanceof ZodError) {
      const [issue] = error.issues
      return { ok: false, error: issue.message, field: issue.path.join('.') || undefined }
    }
    console.error(
      JSON.stringify({ level: 'error', msg: 'status_action_failed', err: String(error) }),
    )
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

// Arguments come from the browser, so the service validates them whatever their declared type.

export async function createMonitorAction(
  input: service.NewMonitor,
): Promise<StatusActionResult<Monitor>> {
  return statusAction(() => service.createMonitor(input))
}
/** `config` is replaced as a whole; secrets left out of it are kept, empty ones removed. */
export async function updateMonitorAction(
  id: number,
  patch: Partial<MonitorInput>,
): Promise<StatusActionResult<Monitor>> {
  return statusAction(() => service.updateMonitor(id, patch))
}
/** The caller leaves the monitor's page and refreshes; refreshing here would first flash its 404. */
export async function deleteMonitorAction(id: number): Promise<StatusActionResult<true>> {
  return statusAction(async () => (await service.deleteMonitor(id)) || null, { refresh: false })
}
export async function checkNowAction(id: number): Promise<StatusActionResult<Monitor>> {
  return statusAction(() => service.checkNow(id))
}

export async function createSectionAction(name: string): Promise<StatusActionResult<Section>> {
  return statusAction(() => service.createSection(name))
}
export async function renameSectionAction(
  id: number,
  name: string,
): Promise<StatusActionResult<Section>> {
  return statusAction(() => service.renameSection(id, name))
}
export async function deleteSectionAction(id: number): Promise<StatusActionResult<true>> {
  return statusAction(async () => (await service.deleteSection(id)) || null)
}
export async function arrangeAction(groups: Arrangement): Promise<StatusActionResult<true>> {
  return statusAction(async () => {
    await service.arrange(groups)
    return true as const
  })
}

export async function createIncidentAction(
  input: IncidentInput,
): Promise<StatusActionResult<Incident>> {
  return statusAction(() => service.createIncident(input))
}
export async function updateIncidentAction(
  id: number,
  patch: service.IncidentPatch,
): Promise<StatusActionResult<Incident>> {
  return statusAction(() => service.updateIncident(id, patch))
}
export async function addIncidentUpdateAction(
  id: number,
  update: service.IncidentUpdate,
): Promise<StatusActionResult<Incident>> {
  return statusAction(() => service.addIncidentUpdate(id, update))
}
export async function deleteIncidentAction(id: number): Promise<StatusActionResult<true>> {
  return statusAction(async () => (await service.deleteIncident(id)) || null)
}

export async function createMaintenanceAction(
  input: MaintenanceInput,
): Promise<StatusActionResult<Maintenance>> {
  return statusAction(() => service.createMaintenance(input))
}
export async function updateMaintenanceAction(
  id: number,
  patch: Partial<MaintenanceInput>,
): Promise<StatusActionResult<Maintenance>> {
  return statusAction(() => service.updateMaintenance(id, patch))
}
export async function deleteMaintenanceAction(id: number): Promise<StatusActionResult<true>> {
  return statusAction(async () => (await service.deleteMaintenance(id)) || null)
}
