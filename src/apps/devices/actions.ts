'use server'

import { revalidatePath } from 'next/cache'
import { ZodError } from 'zod'

import { getSession } from '@/auth/session'

import { DeviceKeyTakenError } from './db/devices'
import { FIELD_LABEL } from './form'
import { deviceCreateSchema, deviceIdSchema, deviceReplaceSchema } from './schema'
import { devicesRepo } from './service'
import type { Device } from './types'

export type DeviceActionResult<T> =
  { ok: true; data: T } | { ok: false; error: string; field?: string }

async function deviceAction<T>(run: () => Promise<T | null>): Promise<DeviceActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const data = await run()
    if (data === null) return { ok: false, error: 'This device no longer exists.' }
    return { ok: true, data }
  } catch (error) {
    if (error instanceof DeviceKeyTakenError) {
      return { ok: false, field: 'key', error: 'Another device already has this key.' }
    }
    if (error instanceof ZodError) {
      const [issue] = error.issues
      const field = String(issue.path[0])
      const label = FIELD_LABEL[field]
      return { ok: false, field, error: label ? `${label}: ${issue.message}` : issue.message }
    }
    console.error(
      JSON.stringify({ level: 'error', msg: 'device_action_failed', err: String(error) }),
    )
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

// Arguments come from the browser, so they are validated here whatever their declared type.

export async function createDeviceAction(input: unknown): Promise<DeviceActionResult<Device>> {
  return deviceAction(async () => {
    const device = await devicesRepo.create(deviceCreateSchema.parse(input))
    revalidatePath('/-/devices', 'layout')
    return device
  })
}

/** The form holds every field, so it replaces the device. */
export async function updateDeviceAction(
  id: number,
  input: unknown,
): Promise<DeviceActionResult<Device>> {
  return deviceAction(async () => {
    const device = await devicesRepo.replace(
      deviceIdSchema.parse(id),
      deviceReplaceSchema.parse(input),
    )
    revalidatePath('/-/devices', 'layout')
    return device
  })
}

/** The caller leaves the device's page and refreshes; revalidating here would first flash its 404. */
export async function deleteDeviceAction(id: number): Promise<DeviceActionResult<true>> {
  return deviceAction(async () => (await devicesRepo.delete(deviceIdSchema.parse(id))) || null)
}

/** After the photo was changed with /-/devices/photos/<id>. */
export async function refreshDevicesAction(): Promise<void> {
  const session = await getSession()
  if (session.status === 'ok') revalidatePath('/-/devices', 'layout')
}
