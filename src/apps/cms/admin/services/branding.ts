import { cache } from 'react'

import { getPayloadClient, type AdminContext } from '@/apps/cms/admin/context'
import { brandingFormSchema } from '@/apps/cms/admin/schemas'
import { BRANDING_DEFAULTS } from '@/apps/cms/globals/Branding'

import { toMediaSummary, type MediaSummary } from './media'

export interface BrandingData {
  name: string
  tagline: string
  icon: MediaSummary | null
  favicon: MediaSummary | null
}

export const DEFAULT_BRANDING: BrandingData = { ...BRANDING_DEFAULTS, icon: null, favicon: null }

/**
 * Branding for rendering (sidebar name, page titles, favicon). Read with access
 * overridden: it is display-only data, and the sign-in pages need it before anyone
 * is authenticated. Falls back to the defaults if the table is not there yet.
 */
export const getBranding = cache(async (): Promise<BrandingData> => {
  try {
    const payload = await getPayloadClient()
    const doc = await payload.findGlobal({ slug: 'branding', depth: 1, overrideAccess: true })
    return {
      name: doc.name?.trim() || DEFAULT_BRANDING.name,
      tagline: doc.tagline ?? DEFAULT_BRANDING.tagline,
      icon: toMediaSummary(doc.icon),
      favicon: toMediaSummary(doc.favicon),
    }
  } catch {
    return DEFAULT_BRANDING
  }
})

export async function updateBranding(ctx: AdminContext, values: unknown): Promise<BrandingData> {
  const data = brandingFormSchema.parse(values)
  const doc = await ctx.payload.updateGlobal({
    slug: 'branding',
    data,
    depth: 1,
    user: ctx.user,
    overrideAccess: false,
  })
  return {
    name: doc.name,
    tagline: doc.tagline ?? '',
    icon: toMediaSummary(doc.icon),
    favicon: toMediaSummary(doc.favicon),
  }
}
