import type { Metadata } from 'next'
import Link from 'next/link'

import { DeleteItemButton } from '@/apps/items/components/delete-item-button'
import { GotItemButton } from '@/apps/items/components/got-item-button'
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
import { Badge } from '@/components/reui/badge'
import { CrumbLabel } from '@/components/shell/crumbs'
import { DetailLayout, FactList, PageContainer, PageHeader } from '@/components/shell/page'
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
    <PageContainer>
      <CrumbLabel href={`/-/items/${item.id}`} label={item.name} />
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        nativeButton={false}
        render={<Link href="/-/items" />}
      >
        <ArrowLeftIcon /> All items
      </Button>
      <div className="grid justify-items-start gap-2">
        {item.status !== 'owned' && <Badge variant={status.tone}>{status.label}</Badge>}
        <PageHeader
          className="w-full"
          title={<span className="wrap-anywhere">{item.name}</span>}
          description={
            item.series && (
              <ListLink href={itemsHref({ series: item.series })}>{item.series}</ListLink>
            )
          }
          actions={
            <>
              {item.status === 'wishlist' && <GotItemButton id={item.id} />}
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link href={`/-/items/${item.id}/edit`} />}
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
            </>
          }
        />
      </div>

      <DetailLayout
        aside={
          <>
            <FactList
              items={facts.map(([label, value]) => ({
                key: label,
                label,
                value: value ? <span className="wrap-anywhere">{value}</span> : null,
              }))}
            />
            {item.tags.length > 0 && (
              <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/8 dark:ring-foreground/10">
                <ul aria-label="Tags" className="flex flex-wrap gap-1.5 *:animate-pop">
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
              </div>
            )}
            <p className="text-xs leading-4 text-muted-foreground">
              Added <LocalTime value={item.createdAt} />
            </p>
          </>
        }
      >
        <div className="mx-auto w-full max-w-xl">
          <PhotoGallery images={item.images} name={item.name} />
        </div>
        {item.notes && (
          <div className="animate-item rounded-2xl bg-card p-5 ring-1 ring-foreground/8 dark:ring-foreground/10">
            <p className="max-w-prose leading-relaxed wrap-anywhere whitespace-pre-line">
              {item.notes}
            </p>
          </div>
        )}
      </DetailLayout>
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
