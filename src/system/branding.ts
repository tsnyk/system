import { createHash } from 'node:crypto'

import { SYSTEM_NAME } from '@/components/system-brand'

import { accentFromHex, DEFAULT_ACCENT, type Accent } from './accent'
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
}

const BUILT_IN: Stored = {
  name: null,
  icon: null,
  favicon: null,
  accent_hue: null,
  accent_color: null,
}

/** Every page shows the name, so it is kept in memory. One process serves the whole system. */
const globalStore = globalThis as typeof globalThis & { __systemBranding?: Stored }

async function load(): Promise<Stored> {
  if (!globalStore.__systemBranding) {
    const pool = await getSystemPool()
    const { rows } = await pool.query<Stored>(
      'SELECT name, icon, favicon, accent_hue, accent_color FROM system.branding',
    )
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
  }
}

export async function getBrandingImage(image: BrandingImage): Promise<Buffer | null> {
  return (await load())[image]
}

/** `undefined` keeps what is stored, `null` goes back to the built-in one. */
export async function saveSystemBranding(change: Partial<Stored>): Promise<void> {
  const fields = (['name', 'icon', 'favicon', 'accent_hue', 'accent_color'] as const).filter(
    (key) => change[key] !== undefined,
  )
  if (fields.length === 0) return
  const pool = await getSystemPool()
  await pool.query(
    `UPDATE system.branding
     SET ${fields.map((field, index) => `${field} = $${index + 1}`).join(', ')}, updated_at = now()`,
    fields.map((field) => change[field]),
  )
  globalStore.__systemBranding = undefined
}
