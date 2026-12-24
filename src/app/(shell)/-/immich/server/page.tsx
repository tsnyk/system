import type { Metadata } from 'next'

import { immichConfig } from '@/apps/immich/client'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { formatBytes, formatCount } from '@/apps/immich/format'
import {
  getAssetStats,
  getMe,
  getServerStats,
  getStorage,
  getVersion,
} from '@/apps/immich/server/service'
import { requireSession } from '@/auth/session'
import { DetailLayout, FactList, PageSection } from '@/components/shell/page'
import { Progress } from '@/components/ui/progress'

export const metadata: Metadata = { title: 'Storage' }

export default async function ImmichServerPage() {
  await requireSession()
  return (
    <ImmichPage title="Storage" description="How much is in Immich, and how full its disk is.">
      <ServerContent />
    </ImmichPage>
  )
}

async function ServerContent() {
  const config = immichConfig()
  const [version, me, stats, archived, trashed, storage, server] = await Promise.all([
    getVersion(),
    getMe(),
    getAssetStats({ visibility: 'timeline' }),
    getAssetStats({ visibility: 'archive' }),
    getAssetStats({ isTrashed: true }),
    getStorage(),
    getServerStats(),
  ])
  if (!me.ok) return <ImmichProblem error={me.error} retryHref="/-/immich/server" />

  const v = version.ok
    ? `v${version.data.major}.${version.data.minor}.${version.data.patch}`
    : 'Unknown'
  return (
    <DetailLayout
      aside={
        <FactList
          title="Connection"
          items={[
            { label: 'Server', value: config ? new URL(config.url).host : null },
            { label: 'Immich version', value: v },
            {
              label: 'Signed in as',
              value: me.data.name?.trim() ? `${me.data.name} (${me.data.email})` : me.data.email,
            },
            { label: 'Role', value: me.data.isAdmin ? 'Administrator' : 'User' },
          ]}
        />
      }
    >
      <PageSection title="Your library">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Photos" value={stats.ok ? stats.data.images : null} />
          <Stat label="Videos" value={stats.ok ? stats.data.videos : null} />
          <Stat label="Archived" value={archived.ok ? archived.data.total : null} />
          <Stat label="In the trash" value={trashed.ok ? trashed.data.total : null} />
        </div>
      </PageSection>

      <PageSection title="Disk">
        {storage.ok ? (
          <div className="grid gap-3 rounded-[18px] bg-card p-5 ring-1 ring-foreground/8 dark:ring-foreground/10">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="type-card-title">
                {storage.data.diskUse} of {storage.data.diskSize} used
              </span>
              <span className="type-caption text-muted-foreground">
                {storage.data.diskAvailable} free
              </span>
            </div>
            <Progress
              value={Math.round(storage.data.diskUsagePercentage)}
              aria-label={`Disk ${Math.round(storage.data.diskUsagePercentage)}% full`}
            />
          </div>
        ) : (
          <p className="text-muted-foreground">{storage.error.message}</p>
        )}
      </PageSection>

      {server.ok && (
        <PageSection title="Everyone on this server" description="Only administrators see this.">
          <div className="overflow-x-auto overscroll-x-contain rounded-[18px] bg-card ring-1 ring-foreground/8 dark:ring-foreground/10">
            <table className="w-full min-w-md text-left text-sm">
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">
                    User
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">
                    Photos
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">
                    Videos
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">
                    Space
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {server.data.usageByUser.map((user) => (
                  <tr key={user.userId}>
                    <td className="px-5 py-3">{user.userName}</td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {user.photos.toLocaleString('en')}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {user.videos.toLocaleString('en')}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {formatBytes(user.usage)}
                      {user.quotaSizeInBytes ? ` of ${formatBytes(user.quotaSizeInBytes)}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t font-medium">
                <tr>
                  <td className="px-5 py-3">
                    {formatCount(server.data.usageByUser.length, 'user')}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">
                    {server.data.photos.toLocaleString('en')}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">
                    {server.data.videos.toLocaleString('en')}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">
                    {formatBytes(server.data.usage)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </PageSection>
      )}
    </DetailLayout>
  )
}

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="grid gap-1 rounded-[18px] bg-card p-4 ring-1 ring-foreground/8 sm:p-5 dark:ring-foreground/10">
      <span className="type-caption text-muted-foreground">{label}</span>
      <span className="type-section tabular-nums">
        {value === null ? '—' : value.toLocaleString('en')}
      </span>
    </div>
  )
}
