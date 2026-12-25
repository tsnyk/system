import type { Metadata } from 'next'
import Link from 'next/link'

import { Amount } from '@/apps/finance/components/money'
import { SlipPicture } from '@/apps/finance/components/slip-picture'
import { formatDay, plural } from '@/apps/finance/format'
import { receiverHref } from '@/apps/finance/href'
import { receiverName } from '@/apps/finance/labels'
import { listReceivers } from '@/apps/finance/service'
import { requireSession } from '@/auth/session'
import { ImageIcon, PlusIcon } from '@/components/icons'
import { EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

export const metadata: Metadata = { title: 'Slips' }

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** Every slip, by who received the money. */
export default async function SlipsPage({ searchParams }: Props) {
  await requireSession()
  const { q } = await searchParams
  const query = (typeof q === 'string' ? q : '').trim().normalize('NFC').slice(0, 200)
  const receivers = await listReceivers(query)
  const addButton = (
    <Button nativeButton={false} render={<Link href="/-/finance/slips/add" />}>
      <PlusIcon /> Add slips
    </Button>
  )
  if (receivers.length === 0 && !query) {
    return (
      <PageContainer>
        <PageHeader title="Slips" />
        <EmptyState icon={<ImageIcon />} title="No slips yet" action={addButton} />
      </PageContainer>
    )
  }
  return (
    <PageContainer>
      <PageHeader title="Slips" actions={addButton} />
      <form role="search" className="max-w-sm">
        <Input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Search receivers"
          aria-label="Search receivers"
        />
      </form>
      {receivers.length === 0 ? (
        <EmptyState title="No matching receivers" />
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {receivers.map(({ key, name, slips, total, last, covers }) => (
            <li key={key}>
              <Link
                href={receiverHref(key)}
                className="group grid h-full content-start gap-3 rounded-2xl bg-card p-3 text-sm ring-1 ring-foreground/8 transition-colors duration-150 hover:bg-accent/60 dark:ring-foreground/10"
              >
                <span className="grid aspect-square grid-cols-3 gap-1 overflow-hidden rounded-xl bg-muted">
                  {covers.map((id, i) => (
                    <SlipPicture
                      key={id}
                      id={id}
                      className={`size-full min-h-0 ${COVER[covers.length - 1][i]}`}
                    />
                  ))}
                </span>
                <span className="grid gap-0.5 px-1 pb-1">
                  <span className="line-clamp-2 font-medium wrap-anywhere">
                    {receiverName(key, name)}
                  </span>
                  <Amount amount={total} className="font-medium" />
                  <span className="text-xs text-muted-foreground">
                    {[plural(slips, 'slip'), last && formatDay(last)].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  )
}

/** Three columns: one picture fills them, two share them, three stand side by side. */
const COVER = [['col-span-3'], ['col-span-2', ''], ['', '', '']]
