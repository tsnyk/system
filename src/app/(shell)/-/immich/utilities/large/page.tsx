import type { Metadata } from 'next'

import { LargeFiles } from '@/apps/immich/components/large-files'
import { LinkTabs } from '@/apps/immich/components/link-tabs'
import { ImmichPage } from '@/apps/immich/components/page'
import { ImmichProblem } from '@/apps/immich/components/problem'
import { TabContent } from '@/apps/immich/components/tab-content'
import { IMMICH_PATH } from '@/apps/immich/href'
import { fileSize, getLargeFiles, LARGE_FILES } from '@/apps/immich/server/library'
import { requireSession } from '@/auth/session'
import { HardDriveIcon } from '@/components/icons'
import { CrumbTrail } from '@/components/shell/crumbs'
import { EmptyState } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Large files' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const HREF = `${IMMICH_PATH}/utilities/large`
const SIZES = ['10', '50', '100', '500']

export default async function ImmichLargeFilesPage({ searchParams }: Props) {
  await requireSession()
  const { from } = await searchParams
  const current = typeof from === 'string' && SIZES.includes(from) ? from : '50'
  return (
    <ImmichPage
      title="Large files"
      description={`The largest photos and videos, up to ${LARGE_FILES} of them.`}
    >
      <CrumbTrail crumbs={[{ label: 'Large files', href: `${IMMICH_PATH}/utilities/large` }]} />
      <LinkTabs
        label="Smallest size"
        current={current}
        tabs={SIZES.map((size) => ({
          value: size,
          title: `Over ${size} MB`,
          href: `${HREF}?from=${size}`,
        }))}
      />
      <TabContent tab={current}>
        <Files megabytes={Number(current)} />
      </TabContent>
    </ImmichPage>
  )
}

async function Files({ megabytes }: { megabytes: number }) {
  const files = await getLargeFiles(megabytes * 1024 * 1024)
  if (!files.ok) return <ImmichProblem error={files.error} retryHref={HREF} />
  if (files.data.length === 0) {
    return (
      <EmptyState
        icon={<HardDriveIcon />}
        title="Nothing this large"
        description={`No photo or video is over ${megabytes} MB.`}
      />
    )
  }
  return <LargeFiles files={files.data.map((asset) => ({ asset, size: fileSize(asset) }))} />
}
