'use server'

import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { z } from 'zod'

import { getSession } from '@/auth/session'

import { isUuid, type ImmichResult } from '../client'
import { IMMICH_PATH } from '../href'
import * as service from '../server/service'
import { parseView, VIEW_COOKIE } from '../view'

export type ImmichActionResult = { ok: true; count?: number } | { ok: false; error: string }

const idsSchema = z.array(z.string().refine(isUuid, 'Not an Immich id')).min(1).max(1000)

// Arguments come from the browser, so they are checked here whatever their declared type.
async function run(
  call: () => Promise<ImmichResult<{ count: number } | void>> | null,
): Promise<ImmichActionResult> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  const request = call()
  if (!request) return { ok: false, error: 'Nothing was chosen.' }
  const result = await request
  if (!result.ok) return { ok: false, error: result.error.message }
  revalidatePath(IMMICH_PATH, 'layout')
  return {
    ok: true,
    ...(result.data && 'count' in result.data ? { count: result.data.count } : {}),
  }
}

const parseIds = (ids: unknown) => {
  const parsed = idsSchema.safeParse(ids)
  return parsed.success ? parsed.data : null
}

export async function setFavoriteAction(ids: unknown, isFavorite: unknown) {
  return run(() => {
    const list = parseIds(ids)
    return list && typeof isFavorite === 'boolean'
      ? service.updateAssets(list, { isFavorite })
      : null
  })
}

export async function setArchivedAction(ids: unknown, archived: unknown) {
  return run(() => {
    const list = parseIds(ids)
    return list && typeof archived === 'boolean'
      ? service.updateAssets(list, { visibility: archived ? 'archive' : 'timeline' })
      : null
  })
}

export async function trashAction(ids: unknown) {
  return run(() => {
    const list = parseIds(ids)
    return list ? service.deleteAssets(list) : null
  })
}

export async function deleteForeverAction(ids: unknown) {
  return run(() => {
    const list = parseIds(ids)
    return list ? service.deleteAssets(list, { force: true }) : null
  })
}

export async function restoreAction(ids: unknown) {
  return run(() => {
    const list = parseIds(ids)
    return list ? service.restoreAssets(list) : null
  })
}

export async function restoreTrashAction() {
  return run(() => service.restoreTrash())
}

export async function emptyTrashAction() {
  return run(() => service.emptyTrash())
}

/** Saves how the timelines look, for this browser. */
export async function saveViewAction(view: unknown): Promise<ImmichActionResult> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  const parsed = parseView(typeof view === 'object' ? JSON.stringify(view) : undefined)
  ;(await cookies()).set(VIEW_COOKIE, JSON.stringify(parsed), {
    path: IMMICH_PATH,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
  })
  revalidatePath(IMMICH_PATH, 'layout')
  return { ok: true }
}
