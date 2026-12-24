import { Bookcheck } from '@/apps/books/components/bookcheck'
import { requireSession } from '@/auth/session'
import { BOOKCHECK_SIGN_IN_PATH } from '@/lib/paths'
import { getSystemBackgrounds, getSystemBranding } from '@/system/branding'

export default async function BookcheckPage() {
  await requireSession(BOOKCHECK_SIGN_IN_PATH)
  const [{ name, iconUrl }, backgrounds] = await Promise.all([
    getSystemBranding(),
    getSystemBackgrounds(),
  ])
  return <Bookcheck system={{ name, iconUrl }} backgrounds={backgrounds} />
}
