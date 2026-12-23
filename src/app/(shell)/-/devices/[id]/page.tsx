import type { Metadata } from 'next'
import Link from 'next/link'
import type React from 'react'

import { DeleteDeviceButton } from '@/apps/devices/components/delete-device-button'
import { DevicePhoto } from '@/apps/devices/components/device-photo'
import { devicesHref, photoSrc } from '@/apps/devices/devices-href'
import { getDeviceOr404 } from '@/apps/devices/get-device'
import { formatDay, formatMoney, KIND, makeAndModel, osLabel, STATUS } from '@/apps/devices/labels'
import { ArrowLeftIcon, PencilIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Badge } from '@/components/reui/badge'
import { CrumbLabel } from '@/components/shell/crumbs'
import { DetailLayout, FactList, PageContainer, PageHeader } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getDeviceOr404((await params).id)).name }
}

type Fact = [label: string, value: React.ReactNode]

export default async function DevicePage({ params }: Props) {
  const device = await getDeviceOr404((await params).id)
  const status = STATUS[device.status]
  const today = new Date().toISOString().slice(0, 10)
  const warrantyOver = device.warrantyUntil !== null && device.warrantyUntil < today
  const mono = (value: string | null) => value && <span className="font-mono">{value}</span>
  const list = (values: string[]) =>
    values.length > 0 && (
      <ul className="grid gap-0.5 font-mono">
        {values.map((value) => (
          <li key={value}>{value}</li>
        ))}
      </ul>
    )

  const keyFacts: Fact[] = [
    [
      'Kind',
      <ListLink key="kind" href={devicesHref({ kind: device.kind })}>
        {KIND[device.kind].label}
      </ListLink>,
    ],
    [
      'Status',
      <ListLink key="status" href={devicesHref({ status: device.status })}>
        {status.label}
      </ListLink>,
    ],
    [
      'Manufacturer',
      device.manufacturer && (
        <ListLink href={devicesHref({ manufacturer: device.manufacturer })}>
          {device.manufacturer}
        </ListLink>
      ),
    ],
    ['Model', device.model],
    ['Serial number', mono(device.serialNumber)],
    [
      'Location',
      device.location && (
        <ListLink href={devicesHref({ location: device.location })}>{device.location}</ListLink>
      ),
    ],
    [
      'Owner',
      device.owner && (
        <ListLink href={devicesHref({ owner: device.owner })}>{device.owner}</ListLink>
      ),
    ],
    ['Bought', device.purchasedOn && formatDay(device.purchasedOn)],
    ['Price', device.price !== null && formatMoney(device.price, device.currency)],
    ['Shop', device.shop],
    [
      'Warranty until',
      device.warrantyUntil && (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          {formatDay(device.warrantyUntil)}
          {warrantyOver && <Badge variant="secondary">Ended</Badge>}
        </span>
      ),
    ],
    ['Device key', mono(device.key)],
    ['Last reported', device.lastSeenAt && <LocalTime value={device.lastSeenAt} />],
  ]
  const system: Fact[] = [
    ['Operating system', osLabel(device)],
    ['Hostname', mono(device.hostname)],
    ['Processor', device.cpu],
    ['Memory', device.ram],
    ['Storage', device.storage],
  ]
  const network: Fact[] = [
    ['IP addresses', list(device.ipAddresses)],
    ['MAC addresses', list(device.macAddresses)],
  ]
  const specs = Object.entries(device.specs)
  const has = (facts: Fact[]) => facts.some(([, value]) => value)

  return (
    <PageContainer>
      <CrumbLabel href={`/-/devices/${device.id}`} label={device.name} />
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        nativeButton={false}
        render={<Link href="/-/devices" />}
      >
        <ArrowLeftIcon /> All devices
      </Button>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {/* The kind; the photo itself is below. */}
        <DevicePhoto src={null} kind={device.kind} className="size-16 shrink-0 rounded-2xl" />
        <PageHeader
          className="min-w-0 flex-1"
          title={<span className="wrap-anywhere">{device.name}</span>}
          description={makeAndModel(device) ?? KIND[device.kind].label}
          actions={
            <>
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/-/devices/${device.id}/edit`} />}
              >
                <PencilIcon /> Edit
              </Button>
              <DeleteDeviceButton id={device.id} name={device.name} />
            </>
          }
        />
      </div>

      <DetailLayout
        aside={
          <>
            <FactList
              title="Key facts"
              items={keyFacts.map(([label, value]) => ({
                key: label,
                label,
                value: value || null,
              }))}
            />
            {device.tags.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>
                    <h2>Tags</h2>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
                    {device.tags.map((tag) => (
                      <li key={tag} className="max-w-full">
                        <Badge
                          variant="outline"
                          className="max-w-full"
                          render={<Link href={devicesHref({ tag })} />}
                        >
                          <span className="truncate">{tag}</span>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}
            <p className="text-xs leading-4 text-muted-foreground">
              Added <LocalTime value={device.createdAt} />
              {device.updatedAt !== device.createdAt && (
                <>
                  {' '}
                  · changed <LocalTime value={device.updatedAt} />
                </>
              )}
            </p>
          </>
        }
      >
        {device.photo && (
          <Card className="p-0">
            <DevicePhoto
              src={photoSrc(device)}
              kind={device.kind}
              name={device.name}
              fit="contain"
              className="aspect-4/3 rounded-none bg-muted/50"
            />
          </Card>
        )}
        {has(system) && <FactsCard title="System" facts={system} />}
        {has(network) && <FactsCard title="Network" facts={network} />}
        {specs.length > 0 && (
          <FactsCard
            title="More specs"
            facts={specs.map(([name, value]) => [
              name,
              typeof value === 'string' ||
              typeof value === 'number' ||
              typeof value === 'boolean' ? (
                String(value)
              ) : (
                <pre className="overflow-x-auto font-mono text-xs leading-5 whitespace-pre-wrap">
                  {JSON.stringify(value, null, 2)}
                </pre>
              ),
            ])}
          />
        )}
        {device.notes && (
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Notes</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="max-w-prose text-sm leading-[22px] wrap-anywhere whitespace-pre-line">
                {device.notes}
              </p>
            </CardContent>
          </Card>
        )}
        {!has(system) && !has(network) && specs.length === 0 && !device.notes && (
          <Card>
            <CardContent className="text-sm text-muted-foreground">
              No system, network or other details yet.{' '}
              <Link
                href={`/-/devices/${device.id}/edit`}
                className="text-foreground underline-offset-2 hover:underline"
              >
                Add them
              </Link>
              , or let the device report itself through the API.
            </CardContent>
          </Card>
        )}
      </DetailLayout>
    </PageContainer>
  )
}

function FactsCard({ title, facts }: { title: string; facts: Fact[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 text-sm">
          {facts.map(
            ([label, value]) =>
              value && (
                <div
                  key={label}
                  className="grid gap-0.5 sm:grid-cols-[minmax(0,10rem)_1fr] sm:gap-4"
                >
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 wrap-anywhere">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </CardContent>
    </Card>
  )
}

function ListLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="underline-offset-2 hover:underline">
      {children}
    </Link>
  )
}
