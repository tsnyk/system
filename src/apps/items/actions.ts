'use server'

import { revalidatePath } from 'next/cache'
import { ZodError } from 'zod'

import { getSession } from '@/auth/session'

import { ImageError } from './db/images'
import { FIELD_LABEL } from './form'
import { daySchema, itemCreateSchema, itemIdSchema, itemPatchSchema } from './schema'
import { itemsRepo } from './service'
import type { Item } from './types'

export type ItemActionResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** `gone`: the error when `run` finds nothing. */
async function itemAction<T>(
  run: () => Promise<T | null>,
  gone = 'This item no longer exists.',
): Promise<ItemActionResult<T>> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const data = await run()
    if (data === null) return { ok: false, error: gone }
    return { ok: true, data }
  } catch (error) {
    if (error instanceof ImageError) return { ok: false, error: error.message }
    if (error instanceof ZodError) {
      const [issue] = error.issues
      const field = FIELD_LABEL[String(issue.path[0])]
      return { ok: false, error: field ? `${field}: ${issue.message}` : issue.message }
    }
    console.error(JSON.stringify({ level: 'error', msg: 'item_action_failed', err: String(error) }))
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}

function revalidateItems() {
  revalidatePath('/-/items', 'layout')
  revalidatePath('/-/wishlist')
}

// Arguments come from the browser, so they are validated here whatever their declared type.

export async function createItemAction(input: unknown): Promise<ItemActionResult<Item>> {
  return itemAction(async () => {
    const item = await itemsRepo.create(itemCreateSchema.parse(input))
    revalidateItems()
    return item
  })
}

export async function updateItemAction(
  id: number,
  patch: unknown,
): Promise<ItemActionResult<Item>> {
  return itemAction(async () => {
    const item = await itemsRepo.update(itemIdSchema.parse(id), itemPatchSchema.parse(patch))
    revalidateItems()
    return item
  })
}

/** A wish that was bought. `today` is the person's own day, which the server cannot know. */
export async function gotItemAction(id: number, today: string): Promise<ItemActionResult<Item>> {
  return itemAction(async () => {
    const item = await itemsRepo.got(itemIdSchema.parse(id), daySchema.parse(today))
    revalidateItems()
    return item
  }, 'This item is not on your wishlist any more.')
}

/** The caller leaves the item's page and refreshes; revalidating here would first flash its 404. */
export async function deleteItemAction(id: number): Promise<ItemActionResult<true>> {
  return itemAction(async () => (await itemsRepo.delete(itemIdSchema.parse(id))) || null)
}
