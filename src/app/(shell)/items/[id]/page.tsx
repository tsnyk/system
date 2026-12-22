import type { Metadata } from 'next'
import Link from 'next/link'

import { DeleteItemButton } from '@/apps/items/components/delete-item-button'
import { PhotoGallery } from '@/apps/items/components/photo-gallery'
import { getItemOr404 } from '@/apps/items/get-item'
import { itemsHref } from '@/apps/items/items-href'
import {
  CATEGORY_LABEL,
  CONDITION_LABEL,
  formatDay,
  formatMoney,
  httpUrl,
  STATUS,
} from '@/apps/items/labels'
import { ArrowLeftIcon, ArrowUpRightIcon, PencilIcon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { PageContainer, PageHeader } from '@/components/page-header'
import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getItemOr404((await params).id)).name }
}

export default async function ItemPage({ params }: Props) {
  const item = await getItemOr404((await params).id)
  const productPage = httpUrl(item.storeUrl)
  const status = STATUS[item.status]

  const facts: [string, React.ReactNode][] = [
    [
      'Category',
      <ListLink key="category" href={itemsHref({ category: item.category })}>
        {CATEGORY_LABEL[item.category]}
      </ListLink>,
    ],
    ['Quantity', item.quantity > 1 && item.quantity],
    [
      'Characters',
      item.characters.length > 0 &&
        item.characters.map((name, i) => (
          <span key={name}>
            {i > 0 && ', '}
            <ListLink href={itemsHref({ q: name })}>{name}</ListLink>
          </span>
        )),
    ],
    ['Brand', item.brand && <ListLink href={itemsHref({ q: item.brand })}>{item.brand}</ListLink>],
    [
      'Store',
      item.store && <ListLink href={itemsHref({ store: item.store })}>{item.store}</ListLink>,
    ],
    [
      'Price',
      item.price !== null &&
        `${formatMoney(item.price, item.currency)}${item.quantity > 1 ? ' each' : ''}`,
    ],
    ['Bought', item.purchasedOn && formatDay(item.purchasedOn)],
    ['Release', item.releaseOn && formatDay(item.releaseOn)],
    ['Condition', item.condition && CONDITION_LABEL[item.condition]],
    ['Kept at', item.location],
    ['Order number', item.orderNumber],
    ['Barcode', item.barcode && <span className="font-mono">{item.barcode}</span>],
  ]

  return (
    <PageContainer className="max-w-5xl">
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        nativeButton={false}
        render={<Link href="/items" />}
      >
        <ArrowLeftIcon className="transition-transform group-hover/button:-translate-x-0.5" /> All
        items
      </Button>
      <div className="grid gap-6 md:grid-cols-2 md:gap-8">
        <PhotoGallery images={item.images} name={item.name} />
        <div className="stagger grid content-start gap-6 *:animate-item">
          <div className="grid justify-items-start gap-2">
            {item.status !== 'owned' && <Badge variant={status.tone}>{status.label}</Badge>}
            <PageHeader
              title={<span className="wrap-anywhere">{item.name}</span>}
              description={
                item.series && (
                  <ListLink href={itemsHref({ series: item.series })}>{item.series}</ListLink>
                )
              }
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href={`/items/${item.id}/edit`} />}
            >
              <PencilIcon /> Edit
            </Button>
            {productPage && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<a href={productPage} target="_blank" rel="noopener noreferrer" />}
              >
                Product page <ArrowUpRightIcon />
              </Button>
            )}
            <DeleteItemButton id={item.id} name={item.name} />
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            {facts.map(
              ([label, value]) =>
                value && (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mb-2 wrap-anywhere sm:mb-0">{value}</dd>
                  </div>
                ),
            )}
          </dl>
          {item.notes && (
            <p className="max-w-prose text-sm leading-relaxed wrap-anywhere whitespace-pre-line">
              {item.notes}
            </p>
          )}
          {item.tags.length > 0 && (
            <ul aria-label="Tags" className="stagger flex flex-wrap gap-1.5 *:animate-pop">
              {item.tags.map((tag) => (
                <li key={tag} className="max-w-full">
                  <Badge
                    variant="outline"
                    className="max-w-full"
                    render={<Link href={itemsHref({ q: tag })} />}
                  >
                    <span className="truncate">{tag}</span>
                  </Badge>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            Added <LocalTime value={item.createdAt} />
          </p>
        </div>
      </div>
    </PageContainer>
  )
}

function ListLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="underline-offset-2 hover:underline">
      {children}
    </Link>
  )
}
