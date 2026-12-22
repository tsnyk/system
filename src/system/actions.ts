'use server'

import { revalidatePath } from 'next/cache'

import { getSession } from '@/auth/session'

import { saveSystemBranding } from './branding'
import { IconError, MAX_ICON_BYTES, processIcon } from './icon-image'
import { MAX_NAME_LENGTH } from './limits'

export type SaveResult = { ok: true } | { ok: false; error: string }

const ICON_SIZE = 512
const FAVICON_SIZE = 96

/** A new file, `null` for "use the default", or `undefined` when it was left alone. */
async function image(form: FormData, field: string, size: number) {
  const value = form.get(field)
  if (value === 'default') return null
  if (!(value instanceof File) || value.size === 0) return undefined
  if (value.size > MAX_ICON_BYTES) {
    throw new IconError('This image is too large. The limit is 5 MB.')
  }
  return processIcon(Buffer.from(await value.arrayBuffer()), size)
}

/** Fields: name, and icon and favicon as a file or the word "default". */
export async function saveBrandingAction(form: FormData): Promise<SaveResult> {
  const session = await getSession()
  if (session.status !== 'ok') return { ok: false, error: 'Your session has ended. Sign in again.' }
  try {
    const name = String(form.get('name') ?? '')
      .replace(/\s+/g, ' ')
      .trim()
    if (name.length > MAX_NAME_LENGTH || name.includes('\0')) {
      return { ok: false, error: `The name can have at most ${MAX_NAME_LENGTH} characters.` }
    }
    const [icon, favicon] = await Promise.all([
      image(form, 'icon', ICON_SIZE),
      image(form, 'favicon', FAVICON_SIZE),
    ])
    await saveSystemBranding({ name: name || null, icon, favicon })
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (error) {
    if (error instanceof IconError) return { ok: false, error: error.message }
    console.error(
      JSON.stringify({ level: 'error', msg: 'save_branding_failed', err: String(error) }),
    )
    return { ok: false, error: 'Something went wrong. Please try again.' }
  }
}
