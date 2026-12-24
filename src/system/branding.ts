import { createHash } from 'node:crypto'

import { SYSTEM_NAME } from '@/components/shell/system-brand'

import { accentFromHex, DEFAULT_ACCENT, type Accent } from './accent'
import {
  BACKGROUND_DEFAULTS,
  type BackgroundDevice,
  type BackgroundFiles,
  type SystemBackground,
  type SystemBackgrounds,
} from './background/settings'
import { getSystemPool } from './db'

/** Server only. Name, app icon, favicon and colour of the system, set on /-/customization. */
export interface SystemBranding {
  name: string
  /** false: the built-in name is used */
  hasName: boolean
  /** URLs that change with the image, or null for the built-in ones */
  iconUrl: string | null
  faviconUrl: string | null
  /** Colour of the dashboard, the system's pages and the public pages */
  accent: Accent
  /** true: the apps use `accent` too. false: it is the built-in one, and each app has its own */
  accentChosen: boolean
}

export const BRANDING_IMAGES = ['icon', 'favicon'] as const
export type BrandingImage = (typeof BRANDING_IMAGES)[number]

interface Stored {
  name: string | null
  icon: Buffer | null
  favicon: Buffer | null
  /** Chosen before there was a free choice of colour; `accent_color` wins */
  accent_hue: number | null
  accent_color: string | null
  background_image: string | null
  background_small: string | null
  background_video: string | null
  background_dim: number
  background_blur: number
  background_x: number
  background_y: number
  /** Null: phones show the same as computers */
  background_phone: { background: SystemBackground | null } | null
}

const BUILT_IN: Stored = {
  name: null,
  icon: null,
  favicon: null,
  accent_hue: null,
  accent_color: null,
  background_image: null,
  background_small: null,
  background_video: null,
  background_dim: BACKGROUND_DEFAULTS.dim,
  background_blur: BACKGROUND_DEFAULTS.blur,
  background_x: BACKGROUND_DEFAULTS.x,
  background_y: BACKGROUND_DEFAULTS.y,
  background_phone: null,
}

const COLUMNS = Object.keys(BUILT_IN) as (keyof Stored)[]

/** Every page shows the name, so it is kept in memory. One process serves the whole system. */
const globalStore = globalThis as typeof globalThis & { __systemBranding?: Stored }

async function load(): Promise<Stored> {
  if (!globalStore.__systemBranding) {
    const pool = await getSystemPool()
    const { rows } = await pool.query<Stored>(`SELECT ${COLUMNS.join(', ')} FROM system.branding`)
    globalStore.__systemBranding = rows[0] ?? BUILT_IN
  }
  return globalStore.__systemBranding
}

const urlOf = (image: BrandingImage, data: Buffer | null) =>
  data && `/branding/${image}?v=${createHash('sha256').update(data).digest('hex').slice(0, 12)}`

/** Never fails: without the database, pages such as sign-in still show the built-in look. */
export async function getSystemBranding(): Promise<SystemBranding> {
  const stored = await load().catch((error): Stored => {
    console.error(
      JSON.stringify({ level: 'error', msg: 'system_branding_failed', err: String(error) }),
    )
    return BUILT_IN
  })
  return {
    name: stored.name ?? SYSTEM_NAME,
    hasName: stored.name !== null,
    iconUrl: urlOf('icon', stored.icon),
    // An own icon without an own favicon is used for both.
    faviconUrl: urlOf('favicon', stored.favicon) ?? urlOf('icon', stored.icon),
    accent: stored.accent_color
      ? accentFromHex(stored.accent_color)
      : { hue: stored.accent_hue ?? DEFAULT_ACCENT.hue, hex: null },
    accentChosen: stored.accent_color !== null || stored.accent_hue !== null,
  }
}

export async function getBrandingImage(image: BrandingImage): Promise<Buffer | null> {
  return (await load())[image]
}

/**
 * The own backgrounds. Only for pages behind the session: the public ones must not even know their
 * address. Never fails.
 */
export async function getSystemBackgrounds(): Promise<SystemBackgrounds> {
  const stored = await load().catch(() => BUILT_IN)
  const files = filesOf(stored)
  return {
    computer: files && {
      ...files,
      dim: stored.background_dim,
      blur: stored.background_blur,
      x: stored.background_x,
      y: stored.background_y,
    },
    phone: stored.background_phone ? stored.background_phone.background : 'same',
  }
}

const filesOf = (stored: Stored): BackgroundFiles | null =>
  stored.background_image && stored.background_small
    ? {
        image: stored.background_image,
        small: stored.background_small,
        video: stored.background_video,
      }
    : null

/** Null: the built-in background, options included. "same" is only for phones. */
export async function saveSystemBackground(
  device: BackgroundDevice,
  background: SystemBackground | null | 'same',
): Promise<void> {
  if (device === 'phone') {
    await saveSystemBranding({ background_phone: background === 'same' ? null : { background } })
    return
  }
  if (background === 'same') throw new Error('Only phones can follow another device')
  const options = background ?? BACKGROUND_DEFAULTS
  await saveSystemBranding({
    background_image: background?.image ?? null,
    background_small: background?.small ?? null,
    background_video: background?.video ?? null,
    background_dim: options.dim,
    background_blur: options.blur,
    background_x: options.x,
    background_y: options.y,
  })
}

/** `undefined` keeps what is stored, `null` goes back to the built-in one. */
export async function saveSystemBranding(change: Partial<Stored>): Promise<void> {
  const fields = COLUMNS.filter((key) => change[key] !== undefined)
  if (fields.length === 0) return
  const pool = await getSystemPool()
  await pool.query(
    `UPDATE system.branding
     SET ${fields.map((field, index) => `${field} = $${index + 1}`).join(', ')}, updated_at = now()`,
    fields.map((field) => change[field]),
  )
  globalStore.__systemBranding = undefined
}
