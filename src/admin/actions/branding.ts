'use server'

import { revalidatePath } from 'next/cache'

import { adminAction, type ActionResult } from '@/admin/result'
import { updateBranding, type BrandingData } from '@/admin/services/branding'

export async function updateBrandingAction(values: unknown): Promise<ActionResult<BrandingData>> {
  return adminAction(async (ctx) => {
    const branding = await updateBranding(ctx, values)
    // Sidebar, sign-in screens and the favicon all read branding.
    revalidatePath('/', 'layout')
    return branding
  })
}
