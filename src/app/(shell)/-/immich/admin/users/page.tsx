import type { Metadata } from 'next'

import { getAllUsers } from '@/apps/immich/server/admin'
import { AdminPage } from '@/apps/immich/components/admin/page'
import { NewUser, UserList } from '@/apps/immich/components/admin/users'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getUser } from '@/apps/immich/server/cached'
import { getServerConfig } from '@/apps/immich/server/shared-links'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: 'Users of Immich' }

export default async function ImmichUsersPage() {
  await requireSession()
  return (
    <AdminPage
      path="/users"
      description="Who has an account on this Immich."
      actions={<NewUser />}
      content={() => <Users />}
    />
  )
}

async function Users() {
  const [users, me, config] = await Promise.all([getAllUsers(), getUser(), getServerConfig()])
  if (!users.ok) {
    return <ImmichProblem error={users.error} retryHref={`${IMMICH_PATH}/admin/users`} />
  }
  return (
    <UserList
      users={users.data}
      ownId={me.ok ? me.data.id : null}
      deleteDays={config.ok ? config.data.userDeleteDelay : null}
    />
  )
}
