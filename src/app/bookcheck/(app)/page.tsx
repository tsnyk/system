import type { Metadata } from 'next'

import { Bookcheck } from '@/apps/books/components/bookcheck'
import { requireSession } from '@/auth/session'
import { BOOKCHECK_SIGN_IN_PATH } from '@/lib/paths'
import { getSystemBackground } from '@/system/branding'

// Absolute: the layout's template would make it "Bookcheck · Bookcheck".
export const metadata: Metadata = { title: { absolute: 'Bookcheck' } }

export default async function BookcheckPage() {
  await requireSession(BOOKCHECK_SIGN_IN_PATH)
  return <Bookcheck background={await getSystemBackground()} />
}
