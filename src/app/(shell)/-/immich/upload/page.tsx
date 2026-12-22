import type { Metadata } from 'next'

import { ImmichPage } from '@/apps/immich/components/page'
import { Uploader } from '@/apps/immich/components/uploader'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Upload' }

export default async function ImmichUploadPage() {
  await requireSession()
  return (
    <ImmichPage title="Upload" description="Add photos and videos to Immich from this device.">
      <Uploader />
    </ImmichPage>
  )
}
