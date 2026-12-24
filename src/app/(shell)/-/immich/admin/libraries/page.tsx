import type { Metadata } from 'next'
import { cache } from 'react'

import { getAllUsers, getLibraries } from '@/apps/immich/server/admin'
import { LibraryList, NewLibrary } from '@/apps/immich/components/admin/libraries'
import { AdminPage } from '@/apps/immich/components/admin/page'
import { userName } from '@/apps/immich/components/panel'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { IMMICH_PATH } from '@/apps/immich/href'
import { requireSession } from '@/auth/session'
import { FolderTreeIcon } from '@/components/icons'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Libraries of Immich' }

export default async function ImmichLibrariesPage() {
  await requireSession()
  return (
    <AdminPage
      path="/libraries"
      description="Folders with photos that Immich shows without taking them over."
      actions={<AddLibrary />}
      content={() => <Libraries />}
    />
  )
}

/** Who can own a library: every user that is not deleted. */
const getOwners = cache(async () => {
  const users = await getAllUsers()
  return users.ok
    ? users.data
        .filter((user) => user.deletedAt === null)
        .map((user) => ({ id: user.id, name: userName(user) }))
    : []
})

async function AddLibrary() {
  return <NewLibrary owners={await getOwners()} />
}

async function Libraries() {
  const [libraries, owners] = await Promise.all([getLibraries(), getOwners()])
  if (!libraries.ok) {
    return <ImmichProblem error={libraries.error} retryHref={`${IMMICH_PATH}/admin/libraries`} />
  }
  return libraries.data.length === 0 ? (
    <EmptyState
      icon={<FolderTreeIcon />}
      title="No external libraries"
      description="The folders must be mounted into the Immich container first."
    />
  ) : (
    <LibraryList libraries={libraries.data} owners={owners} />
  )
}
