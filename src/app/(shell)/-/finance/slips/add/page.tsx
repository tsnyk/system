import type { Metadata } from 'next'

import { Pages } from '@/apps/finance/components/pages'
import { SlipList } from '@/apps/finance/components/slip-list'
import { SlipUpload } from '@/apps/finance/components/slip-upload'
import { getSlipOverview } from '@/apps/finance/service'
import { hasImmich } from '@/apps/finance/slips/immich'
import { requireSession } from '@/auth/session'
import { FormLayout, PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Add slips' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function SlipsPage({ searchParams }: Props) {
  await requireSession()
  const page = Number((await searchParams).page) || 1
  const overview = await getSlipOverview(Math.trunc(page))
  return (
    <PageContainer>
      <FormLayout>
        <PageHeader title="Add slips" />
        <SlipUpload
          waiting={overview.waiting}
          problem={overview.problem}
          withImmich={hasImmich()}
        />
        <SlipList overview={overview} />
        <Pages
          page={overview.page}
          totalPages={overview.totalPages}
          href={(to) => (to > 1 ? `/-/finance/slips/add?page=${to}` : '/-/finance/slips/add')}
        />
      </FormLayout>
    </PageContainer>
  )
}
