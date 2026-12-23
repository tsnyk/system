import type { Metadata } from 'next'
import Link from 'next/link'

import { getAbout, getVersionCheck, getVersionHistory } from '@/apps/immich/admin'
import { AdminPage } from '@/apps/immich/components/admin-page'
import { Row, Rows } from '@/apps/immich/components/panel'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { formatBytes, formatCount } from '@/apps/immich/format'
import { IMMICH_PATH } from '@/apps/immich/href'
import { getServerStats } from '@/apps/immich/service'
import { requireSession } from '@/auth/session'
import { LocalTime } from '@/components/local-time'
import { FactList, PageSection } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Administration' }

export default async function ImmichAdminPage() {
  await requireSession()
  return (
    <AdminPage
      current="overview"
      description="The Immich server behind these pages."
      content={() => <Overview />}
    />
  )
}

async function Overview() {
  const [about, check, history, stats] = await Promise.all([
    getAbout(),
    getVersionCheck(),
    getVersionHistory(),
    getServerStats(),
  ])
  if (!about.ok) return <ImmichProblem error={about.error} retryHref={`${IMMICH_PATH}/admin`} />
  const latest = check.ok ? check.data.releaseVersion : null
  return (
    <>
      <FactList
        title="Immich"
        items={[
          { label: 'Version', value: about.data.version },
          {
            label: 'Newest version',
            value: !latest ? null : latest === about.data.version ? 'Up to date' : latest,
          },
          { label: 'Node.js', value: about.data.nodejs },
          { label: 'FFmpeg', value: about.data.ffmpeg },
          { label: 'libvips', value: about.data.libvips },
          { label: 'ExifTool', value: about.data.exiftool },
        ]}
      />
      {stats.ok && (
        <PageSection
          title="Library"
          actions={
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`${IMMICH_PATH}/server`} />}
            >
              By user, and the disk
            </Button>
          }
        >
          <p>
            {formatCount(stats.data.photos, 'photo')} and {formatCount(stats.data.videos, 'video')},{' '}
            {formatBytes(stats.data.usage)} for {formatCount(stats.data.usageByUser.length, 'user')}
            .
          </p>
        </PageSection>
      )}
      {history.ok && history.data.length > 0 && (
        <PageSection title="Versions installed">
          <Rows>
            {history.data.slice(0, 20).map((entry) => (
              <Row
                key={entry.id}
                title={entry.version.startsWith('v') ? entry.version : `v${entry.version}`}
                actions={
                  <span className="text-sm text-muted-foreground">
                    <LocalTime value={entry.createdAt} />
                  </span>
                }
              />
            ))}
          </Rows>
        </PageSection>
      )}
    </>
  )
}
