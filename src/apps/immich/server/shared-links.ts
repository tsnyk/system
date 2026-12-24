import { z } from 'zod'

import { immich, type ImmichResult } from '../client'
import type { Album, Asset } from '../types'

/** Server only. Shared links: addresses that show photos to people without an account. */

interface SharedLink {
  id: string
  type: 'ALBUM' | 'INDIVIDUAL'
  key: string
  slug: string | null
  description: string | null
  password: string | null
  createdAt: string
  expiresAt: string | null
  allowDownload: boolean
  allowUpload: boolean
  showMetadata: boolean
  assets: Asset[]
  album?: Album
}

/** What the browser gets to know of a link. Never its password, only that there is one. */
export interface SharedLinkView {
  id: string
  /** The whole address, or only its path when Immich does not know its own outside address. */
  address: string
  complete: boolean
  albumId: string | null
  title: string
  description: string
  slug: string
  hasPassword: boolean
  count: number
  thumbnailId: string | null
  createdAt: string
  expiresAt: string | null
  allowDownload: boolean
  allowUpload: boolean
  showMetadata: boolean
}

export interface ServerConfig {
  externalDomain: string
  trashDays: number
  userDeleteDelay: number
  mapLightStyleUrl: string
  mapDarkStyleUrl: string
  minFaces: number
}

export const getServerConfig = () => immich<ServerConfig>('/server/config')

/** An own address is part of a web address, so only letters, digits, "-" and "_". */
const slug = z
  .string()
  .trim()
  .max(100)
  .regex(/^[A-Za-z0-9_-]*$/, 'Use only letters, digits, “-” and “_” in the address.')
  .transform((value) => value || null)

const options = {
  description: z
    .string()
    .trim()
    .max(1000)
    .transform((value) => value || null),
  slug,
  expiresAt: z.iso
    .datetime()
    .nullable()
    .refine((value) => !value || Date.parse(value) > Date.now(), 'Choose an expiry in the future.'),
  allowDownload: z.boolean(),
  allowUpload: z.boolean(),
  showMetadata: z.boolean(),
}
const password = z.string().max(200)

const id = z.uuid()

export const createLinkSchema = z.object({
  ...options,
  password: password.transform((value) => value || null),
  target: z.union([
    z.strictObject({ assetIds: z.array(id).min(1).max(5000) }),
    z.strictObject({ albumId: id }),
  ]),
})

export const editLinkSchema = z.object({
  ...options,
  // Left out when it has not been touched, so that an expired link can still be edited.
  expiresAt: options.expiresAt.optional(),
  id,
  /** Absent: keep the one it has. Null: no password from now on. */
  password: password.min(1).nullable().optional(),
})

export type CreateLinkInput = z.input<typeof createLinkSchema>
export type EditLinkInput = z.input<typeof editLinkSchema>

/** Photos without their details cannot be handed out as originals, which carry them. */
const withDownloadRule = <T extends { showMetadata: boolean; allowDownload: boolean }>(
  value: T,
) => ({
  ...value,
  allowDownload: value.allowDownload && value.showMetadata,
})

export function sharedLinkView(link: SharedLink, externalDomain: string): SharedLinkView {
  const path = link.slug ? `/s/${encodeURIComponent(link.slug)}` : `/share/${link.key}`
  const base = /^https?:\/\//.test(externalDomain) ? externalDomain.replace(/\/+$/, '') : ''
  return {
    id: link.id,
    address: base + path,
    complete: base !== '',
    albumId: link.album?.id ?? null,
    title: link.album?.albumName ?? '',
    description: link.description ?? '',
    slug: link.slug ?? '',
    hasPassword: Boolean(link.password),
    count: link.album?.assetCount ?? link.assets.length,
    thumbnailId: link.album?.albumThumbnailAssetId ?? link.assets[0]?.id ?? null,
    createdAt: link.createdAt,
    expiresAt: link.expiresAt,
    allowDownload: link.allowDownload,
    allowUpload: link.allowUpload,
    showMetadata: link.showMetadata,
  }
}

async function asView(request: Promise<ImmichResult<SharedLink>>, slug: string | null) {
  const [link, config] = await Promise.all([request, getServerConfig()])
  if (link.ok) {
    const domain = config.ok ? config.data.externalDomain : ''
    return { ok: true as const, data: sharedLinkView(link.data, domain) }
  }
  // Immich does not say why; two links with one address is what makes this fail.
  if (slug && link.error.message.includes('Failed to save shared link')) {
    const message = 'This own address is already taken. Choose another one.'
    return { ok: false as const, error: { ...link.error, message } }
  }
  return link
}

export async function getSharedLinks(): Promise<ImmichResult<SharedLinkView[]>> {
  const [links, config] = await Promise.all([
    immich<SharedLink[]>('/shared-links'),
    getServerConfig(),
  ])
  if (!links.ok) return links
  const domain = config.ok ? config.data.externalDomain : ''
  return { ok: true, data: links.data.map((link) => sharedLinkView(link, domain)) }
}

export function createSharedLink({ target, ...input }: z.output<typeof createLinkSchema>) {
  return asView(
    immich<SharedLink>('/shared-links', {
      method: 'POST',
      body: {
        type: 'albumId' in target ? 'ALBUM' : 'INDIVIDUAL',
        ...target,
        ...withDownloadRule(input),
      },
    }),
    input.slug,
  )
}

export function updateSharedLink({ id, ...input }: z.output<typeof editLinkSchema>) {
  return asView(
    immich<SharedLink>(`/shared-links/${id}`, { method: 'PATCH', body: withDownloadRule(input) }),
    input.slug,
  )
}

export const deleteSharedLink = (id: string) =>
  immich<void>(`/shared-links/${id}`, { method: 'DELETE' })
