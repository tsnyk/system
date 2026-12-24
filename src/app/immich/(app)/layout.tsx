import type React from 'react'

import ImmichLayout from '@/app/(shell)/-/immich/layout'
import { ImmichFrame } from '@/apps/immich/components/frame/frame'
import { requireSession } from '@/auth/session'
import { IMMICH_SIGN_IN_PATH } from '@/lib/paths'

/** The files below are those of the dashboard's app, so that both always have the same pages. */
export default async function ImmichFullLayout({ children }: { children: React.ReactNode }) {
  await requireSession(IMMICH_SIGN_IN_PATH)
  return (
    <ImmichFrame>
      <ImmichLayout>{children}</ImmichLayout>
    </ImmichFrame>
  )
}
