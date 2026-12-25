import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Amount } from '@/apps/finance/components/money'
import { Pages } from '@/apps/finance/components/pages'
import { RenameReceiver } from '@/apps/finance/components/rename-receiver'
import { SlipPicture } from '@/apps/finance/components/slip-picture'
import { formatDay, plural } from '@/apps/finance/format'
import { receiverHref, slipImage } from '@/apps/finance/href'
import { BANK_LABEL, receiverName } from '@/apps/finance/labels'
import { getReceiver } from '@/apps/finance/service'
import { requireSession } from '@/auth/session'
import { PageContainer, PageHeader } from '@/components/shell/page'

export const metadata: Metadata = { title: 'Receiver' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function ReceiverPage({ searchParams }: Props) {
  await requireSession()
  const { of, page } = await searchParams
  const receiver =
    typeof of === 'string' ? await getReceiver(of, Math.trunc(Number(page)) || 1) : null
  if (!receiver) notFound()
  const { key, name, total, sum, slips } = receiver
  return (
    <PageContainer>
      <PageHeader
        title={receiverName(key, name)}
        actions={key === 'in' ? undefined : <RenameReceiver id={key} name={name} />}
      />
      <p className="text-sm text-muted-foreground">
        {plural(total, 'slip')} · <Amount amount={sum} />
      </p>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {slips.map(({ id, amount, date, time, bank, fileName }) => (
          <li key={id}>
            <a
              href={slipImage(id)}
              target="_blank"
              rel="noreferrer"
              className="grid gap-2 rounded-2xl bg-card p-3 text-sm ring-1 ring-foreground/8 transition-colors duration-150 hover:bg-accent/60 dark:ring-foreground/10"
            >
              <SlipPicture id={id} className="aspect-[3/4] w-full rounded-xl" />
              <span className="grid gap-0.5 px-1 pb-1">
                {amount ? (
                  <Amount amount={amount} className="font-medium" />
                ) : (
                  <span className="wrap-anywhere">{fileName}</span>
                )}
                <span className="text-xs text-muted-foreground">
                  {[date && formatDay(date), time, bank && BANK_LABEL[bank]]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      <Pages
        page={receiver.page}
        totalPages={receiver.totalPages}
        href={(to) => receiverHref(key, to)}
      />
    </PageContainer>
  )
}
