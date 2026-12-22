'use client'

import Link from 'next/link'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { useLookup } from '@/apps/books/use-lookup'
import { ArrowUpRightIcon, ScanBarcodeIcon, SearchIcon } from '@/components/icons'
import { Badge } from '@/components/reui/badge'
import { ScanDialog } from '@/components/scanner/scan-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

import { CATEGORY_LABEL } from '../labels'
import { hasTypo, normalizeBarcode, PRODUCT_SCAN } from '../lookup/barcode'
import { setAutoUse, setShopPhoto, useAutoUse, useShopPhoto } from '../lookup/choices'
import type { LookupProduct, LookupResponse } from '../lookup/types'

const SCAN_TEXT = {
  description: 'Hold the barcode inside the frame.',
  refused: 'That is not a product barcode. Try another one on the package.',
}

/** Shops to look at oneself: opened by the browser, never asked by this server. */
const SHOPS = [
  { name: 'animate Bangkok', url: 'https://animatebkk-online.com/products?s=' },
  { name: 'animate Japan', url: 'https://www.animate-onlineshop.jp/products/list.php?smt=' },
  { name: 'Suruga-ya', url: 'https://www.suruga-ya.jp/search?category=&search_word=' },
]

/** `show`: bring the filled in form into view. */
type Apply = (product: LookupProduct, options?: { show?: boolean }) => void

/** The product, if exactly one is certainly the right one. */
const onlyExact = (products: LookupProduct[]) =>
  products.length === 1 && products[0].match === 'exact' ? products[0] : null

/** Finds a new item by its barcode. */
export function ItemLookup({
  barcode,
  onBarcodeChange,
  onApply,
}: {
  barcode: string
  onBarcodeChange: (barcode: string) => void
  onApply: Apply
}) {
  const number = normalizeBarcode(barcode)
  const autoUse = useAutoUse()
  const shopPhoto = useShopPhoto()
  const searchButton = useRef<HTMLButtonElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const lookup = useLookup<{ barcode: string; again?: boolean }, LookupResponse>('/-/items/lookup')
  const [searched, setSearched] = useState<string | null>(null)
  /** set by a scan until its result has been shown */
  const scanned = useRef(false)

  // Results belong to the number they were searched with; hide them once it is changed.
  const current = searched !== null && searched === number
  const found = current && lookup.state.phase === 'done' ? lookup.state.data : null
  const failed = current && lookup.state.phase === 'error' ? lookup.state.message : null
  const silent = found?.sources.filter(({ status }) => status === 'failed' || status === 'paused')
  const typo = hasTypo(barcode)

  const search = (code: string, { replace = false } = {}) => {
    const again = code === searched && ['done', 'error'].includes(lookup.state.phase)
    setSearched(code)
    void lookup.search({ barcode: code, ...(again && { again }) }, { replace })
  }
  const onScan = (code: string) => {
    onBarcodeChange(code)
    scanned.current = true
    if (lookup.running && searched === code) return
    search(code, { replace: true })
  }

  const onSettled = useEffectEvent(() => {
    const show = scanned.current
    scanned.current = false
    const product = autoUse && found ? onlyExact(found.products) : null
    // One that is already there may be a second piece: filled in, but the note stays in view.
    if (product) onApply(product, { show: show && !found?.existing })
    if (show && (!product || found?.existing))
      results.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
  useEffect(() => {
    if (lookup.state.phase === 'done' || lookup.state.phase === 'error') onSettled()
  }, [lookup.state])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Look up</CardTitle>
        <CardAction className="flex gap-4">
          <Label title="Add the shop’s photo too">
            Photo
            <Switch checked={shopPhoto} onCheckedChange={setShopPhoto} />
          </Label>
          <Label title="Fill in the details as soon as the item is found">
            Auto-use
            <Switch checked={autoUse} onCheckedChange={setAutoUse} />
          </Label>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-5">
        <Field data-invalid={typo || undefined}>
          <FieldLabel htmlFor="barcode">Barcode</FieldLabel>
          <div className="flex flex-wrap gap-2 sm:flex-nowrap">
            <InputGroup className="basis-full sm:basis-auto">
              <InputGroupAddon>
                <ScanBarcodeIcon />
              </InputGroupAddon>
              <InputGroupInput
                id="barcode"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                maxLength={64}
                className="font-mono"
                aria-describedby="barcode-message"
                aria-invalid={typo || undefined}
                value={barcode}
                onChange={(event) => onBarcodeChange(event.target.value)}
                onKeyDown={(event) => {
                  // Hardware scanners end with Enter. That must not start a search, so only move on.
                  if (event.key !== 'Enter') return
                  event.preventDefault()
                  if (number) searchButton.current?.focus()
                }}
              />
            </InputGroup>
            <ScanDialog
              id="scan-barcode"
              target={PRODUCT_SCAN}
              text={SCAN_TEXT}
              onScan={onScan}
              className="flex-1 sm:flex-none"
            />
            <Button
              ref={searchButton}
              className="flex-1 sm:flex-none"
              onClick={() => number && search(number)}
              disabled={!number || lookup.running}
            >
              {lookup.running ? <Spinner /> : <SearchIcon className="animate-pop" />}
              {lookup.running ? 'Searching…' : found || failed ? 'Search again' : 'Search'}
            </Button>
          </div>
          <div id="barcode-message" aria-live="polite" className="empty:hidden">
            {typo && (
              <FieldError className="animate-pop">A digit is wrong. Check the number.</FieldError>
            )}
          </div>
        </Field>

        {failed && (
          <p role="alert" className="animate-shake text-sm text-destructive">
            {failed}
          </p>
        )}
        {found && (
          <div ref={results} className="grid scroll-m-20 gap-3">
            {found.existing && (
              <p
                role="status"
                className="animate-pop rounded-xl border bg-muted/50 p-3 text-sm wrap-anywhere"
              >
                Already in your collection:{' '}
                <Link
                  href={`/-/items/${found.existing.id}`}
                  className="font-medium underline underline-offset-2"
                >
                  {found.existing.name}
                </Link>
              </p>
            )}
            <Results products={found.products} onApply={onApply} />
            {found.products.length === 0 && (
              <p role="status" className="animate-pop text-sm text-muted-foreground">
                Not found. Fill it in below.
              </p>
            )}
            {silent && silent.length > 0 && (
              <p className="animate-pop text-sm text-muted-foreground">
                No answer from {silent.map(({ sourceName }) => sourceName).join(', ')}. Try again
                later.
              </p>
            )}
          </div>
        )}
        {found && !found.products.some(({ match }) => match === 'exact') && (
          <LinkSearch
            key={found.barcode}
            barcode={found.barcode!}
            autoUse={autoUse}
            onApply={onApply}
          />
        )}
      </CardContent>
    </Card>
  )
}

/** For when the search found nothing: the user finds the product's page themselves. */
function LinkSearch({
  barcode,
  autoUse,
  onApply,
}: {
  barcode: string
  autoUse: boolean
  onApply: Apply
}) {
  const lookup = useLookup<{ url: string; barcode: string }, LookupResponse>('/-/items/lookup')
  const [url, setUrl] = useState('')
  const found = lookup.state.phase === 'done' ? lookup.state.data : null

  // The page of another product may have been pasted: that one is for the user to use.
  const onFound = useEffectEvent(({ products }: LookupResponse) => {
    const product = autoUse && onlyExact(products)
    if (product) onApply(product)
  })
  useEffect(() => {
    if (lookup.state.phase === 'done') onFound(lookup.state.data)
  }, [lookup.state])

  return (
    <section aria-label="Use a link" className="grid animate-item gap-3 border-t pt-5">
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {SHOPS.map((shop) => (
          <li key={shop.name}>
            <a
              href={shop.url + barcode.replace(/^0(?=\d{12}$)/, '')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 underline underline-offset-2"
            >
              {shop.name} <ArrowUpRightIcon className="size-3" />
            </a>
          </li>
        ))}
      </ul>
      <Field>
        <FieldLabel htmlFor="product-link">
          Product link
          <span className="font-normal text-muted-foreground">animate Bangkok, animate.shop</span>
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id="product-link"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder="https://…"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <Button
            variant="outline"
            onClick={() => void lookup.search({ url: url.trim(), barcode })}
            disabled={!url.trim() || lookup.running}
          >
            {lookup.running ? <Spinner /> : <SearchIcon className="animate-pop" />}
            {lookup.running ? 'Reading…' : 'Get details'}
          </Button>
        </div>
      </Field>
      {lookup.state.phase === 'error' && (
        <p role="alert" className="animate-shake text-sm text-destructive">
          {lookup.state.message}
        </p>
      )}
      {found && found.products.length === 0 && (
        <p role="status" className="animate-pop text-sm text-muted-foreground">
          {found.sources[0].status === 'not_found'
            ? 'There is no product on that page.'
            : `No answer from ${found.sources[0].sourceName}. Try again later.`}
        </p>
      )}
      {found && <Results products={found.products} onApply={onApply} />}
    </section>
  )
}

function Results({ products, onApply }: { products: LookupProduct[]; onApply: Apply }) {
  if (products.length === 0) return null
  return (
    <ul aria-label="Results" className="grid gap-3">
      {products.map((product, index) => (
        <li
          key={`${product.source}-${index}`}
          className="flex animate-item flex-wrap items-center gap-3 rounded-xl border p-3 text-sm sm:flex-nowrap"
        >
          <div className="grid min-w-0 flex-1 basis-full gap-1 sm:basis-auto">
            <p className="font-medium wrap-anywhere">{product.name}</p>
            <p className="text-muted-foreground wrap-anywhere">
              {[
                product.category && CATEGORY_LABEL[product.category],
                product.series,
                product.price && `${product.currency} ${product.price}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {product.match === 'similar' && <Badge variant="warning-light">Similar</Badge>}
              {product.storeUrl ? (
                <a
                  href={product.storeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 underline underline-offset-2"
                >
                  {product.sourceName} <ArrowUpRightIcon className="size-3" />
                </a>
              ) : (
                product.sourceName
              )}
            </p>
          </div>
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => onApply(product, { show: true })}
          >
            Use
          </Button>
        </li>
      ))}
    </ul>
  )
}
