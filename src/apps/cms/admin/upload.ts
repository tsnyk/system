import { revalidatePath } from 'next/cache'

import type { AdminContext } from '@/apps/cms/admin/context'
import { UserFacingError } from '@/apps/cms/admin/result'
import { uploadMedia, type MediaSummary } from '@/apps/cms/admin/services/media'

/** Shared by the upload server action and the progress-reporting upload route. */
export async function uploadFromFormData(
  ctx: AdminContext,
  formData: FormData,
): Promise<MediaSummary> {
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0)
    throw new UserFacingError('Choose a file to upload.')
  const doc = await uploadMedia(ctx, file, {
    alt: formData.get('alt') ?? '',
    caption: formData.get('caption') ?? '',
    credit: formData.get('credit') ?? '',
  })
  revalidatePath('/admin/media')
  return doc
}
