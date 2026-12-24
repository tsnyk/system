import type { Metadata } from 'next'

import { SETTING_GROUPS } from '@/apps/immich/admin-settings'
import { AdminPage } from '@/apps/immich/components/admin/page'
import Link from '@/apps/immich/components/link'
import { Rows } from '@/apps/immich/components/panel'
import { IMMICH_PATH } from '@/apps/immich/href'
import { requireSession } from '@/auth/session'
import { ChevronRightIcon } from '@/components/icons'

export const metadata: Metadata = { title: 'Settings of Immich' }

export default async function ImmichAdminSettingsPage() {
  await requireSession()
  return (
    <AdminPage
      path="/settings"
      description="How the server works, for everyone who uses it."
      content={() => (
        <Rows>
          {SETTING_GROUPS.map((group) => (
            <li key={group.id}>
              <Link
                href={`${IMMICH_PATH}/admin/settings/${group.id}`}
                className="flex items-center gap-4 p-4 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset sm:px-5"
              >
                <span className="grid min-w-0 flex-1">
                  <span className="font-medium">{group.title}</span>
                  <span className="text-sm text-muted-foreground">{group.description}</span>
                </span>
                <ChevronRightIcon className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </Rows>
      )}
    />
  )
}
