import Link from 'next/link'

import { DevicePhoto } from '@/apps/devices/components/device-photo'
import { DevicesToolbar } from '@/apps/devices/components/devices-toolbar'
import { devicesHref, photoSrc } from '@/apps/devices/devices-href'
import { KIND, makeAndModel, osLabel, STATUS } from '@/apps/devices/labels'
import { deviceListSchema } from '@/apps/devices/schema'
import { devicesRepo } from '@/apps/devices/service'
import type { Device } from '@/apps/devices/types'
import { requireSession } from '@/auth/session'
import { ChevronLeftIcon, ChevronRightIcon, DevicesIcon, PlusIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { CardGrid, EmptyState, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function DevicesPage({ searchParams }: Props) {
  await requireSession()
  // A hand-edited, invalid URL falls back to the plain list.
  const parsed = deviceListSchema.safeParse(await searchParams)
  const { page, limit, ...query } = parsed.data ?? deviceListSchema.parse({})
  const narrowed = Boolean(
    query.q ||
    query.kind ||
    query.status ||
    query.manufacturer ||
    query.location ||
    query.owner ||
    query.tag,
  )
  const [list, facets] = await Promise.all([
    devicesRepo.list({ ...query, page, limit }),
    devicesRepo.facets(),
  ])
  const count = `${list.total} ${list.total === 1 ? 'device' : 'devices'}`

  const addButton = (
    <Button nativeButton={false} render={<Link href="/-/devices/new" />}>
      <PlusIcon /> Add device
    </Button>
  )

  if (list.total === 0 && !narrowed) {
    return (
      <PageContainer>
        <PageHeader
          title="Devices"
          description="Every computer, phone and gadget you own, in one place."
          actions={addButton}
        />
        <EmptyState
          icon={<DevicesIcon />}
          title="No devices yet"
          description="Keep your computers, phones, tablets, servers and routers here: what they are, where they are and when the warranty ends. Devices can also report themselves through the API."
          action={addButton}
        />
      </PageContainer>
    )
  }

  return (
    <PageContainer>
      <PageHeader
        title="Devices"
        description={query.q ? `${count} matching “${query.q}”` : count}
        actions={addButton}
      />
      <DevicesToolbar query={query} facets={facets} />

      {list.total === 0 ? (
        <EmptyState
          className="transition-opacity peer-data-pending:opacity-50"
          title="No matching devices"
          description={
            query.q
              ? 'Every word has to match. Try fewer words or filters.'
              : 'Nothing has this combination of filters.'
          }
          action={
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={devicesHref({ sort: query.sort })} />}
            >
              Show all devices
            </Button>
          }
        />
      ) : (
        <CardGrid list className="transition-opacity duration-200 peer-data-pending:opacity-50">
          {list.devices.map((device) => (
            <li key={device.id} className="min-w-0 animate-item">
              <DeviceCard device={device} />
            </li>
          ))}
        </CardGrid>
      )}

      {list.totalPages > 1 && (
        <nav aria-label="Pages" className="mt-auto flex items-center justify-center gap-4 pt-4">
          <PageLink
            href={list.page > 1 ? devicesHref({ ...query, page: list.page - 1 }) : null}
            label="Previous page"
          >
            <ChevronLeftIcon />
          </PageLink>
          <span key={list.page} className="animate-pop text-sm text-muted-foreground">
            Page {list.page} of {list.totalPages}
          </span>
          <PageLink
            href={
              list.page < list.totalPages ? devicesHref({ ...query, page: list.page + 1 }) : null
            }
            label="Next page"
          >
            <ChevronRightIcon />
          </PageLink>
        </nav>
      )}
    </PageContainer>
  )
}

function DeviceCard({ device }: { device: Device }) {
  const status = STATUS[device.status]
  const subtitle = makeAndModel(device) ?? KIND[device.kind].label
  const facts = [
    osLabel(device),
    device.hostname ?? device.ipAddresses[0] ?? null,
    device.location,
  ].filter(Boolean)
  return (
    <Link
      href={`/-/devices/${device.id}`}
      className="flex h-full gap-4 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50 dark:shadow-none dark:ring-foreground/10"
    >
      <DevicePhoto
        src={photoSrc(device)}
        kind={device.kind}
        className="size-14 shrink-0 rounded-[10px]"
      />
      <div className="grid min-w-0 flex-1 content-start gap-1">
        <div className="flex items-start justify-between gap-2">
          <p className="line-clamp-2 text-base leading-6 font-medium wrap-anywhere">
            {device.name}
          </p>
          {device.status !== 'in_use' && (
            <Badge variant={status.tone} className="mt-0.5 shrink-0">
              {status.label}
            </Badge>
          )}
        </div>
        <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
        {facts.length > 0 && (
          <p className="truncate text-xs leading-4 text-muted-foreground">{facts.join(' · ')}</p>
        )}
      </div>
    </Link>
  )
}

function PageLink({
  href,
  label,
  children,
}: {
  href: string | null
  label: string
  children: React.ReactNode
}) {
  if (!href) {
    return (
      <Button variant="outline" size="icon" aria-label={label} disabled>
        {children}
      </Button>
    )
  }
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      nativeButton={false}
      render={<Link href={href} />}
    >
      {children}
    </Button>
  )
}
