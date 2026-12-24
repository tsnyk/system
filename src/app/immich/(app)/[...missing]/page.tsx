import { notFound } from 'next/navigation'

import { requireSession } from '@/auth/session'

/** An address that is no page says so inside the frame, with the way back to the photos. */
export default async function ImmichMissingPage() {
  await requireSession()
  notFound()
}
