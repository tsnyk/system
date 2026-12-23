'use client'

import Link from 'next/link'
import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { useLookup } from '@/apps/books/use-lookup'
import { SearchIcon } from '@/components/icons'
import { FormActions } from '@/components/shell/page'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { createItemAction, updateItemAction } from '../actions'
import {
  buildItemInput,
  CURRENCIES,
  emptyForm,
  FIELD_LABEL,
  formFromItem,
  webAddress,
  type FieldKey,
  type ItemForm,
} from '../form'
import { CATEGORY_CHOICES } from '../labels'
import { useShopPhoto } from '../lookup/choices'
import { applyOffer, conflicts, offerFrom } from '../lookup/offer'
import type { LookupResponse } from '../lookup/types'
import type { Item } from '../types'

import { ChoiceInput } from './choice-input'
import { PhotoField } from './photo-field'
import { usePhotos } from './use-photos'

/** `at` tells apart two errors with the same message, so that each one shakes. */
type SaveError = { at: number; message: string; field?: FieldKey }
type TextKey = 'name' | 'series' | 'price' | 'quantity' | 'storeUrl' | 'releaseOn' | 'notes'

const PHOTOS_FAILED = 'Some photos were not uploaded. Try them again or remove them, then save.'

/** The shops whose product pages the lookup can read. */
const READABLE_SHOP = /^(www\.)?(animatebkk-online\.com|animate\.shop)$/

const readableLink = (text: string) => {
  const address = webAddress(text)
  return address && READABLE_SHOP.test(new URL(address).hostname) ? address : null
}

/** Adds an item to the wishlist, or edits one on it. It saves by itself and then calls `onDone`. */
export function ItemWishForm({ item, onDone }: { item?: Item; onDone: () => void }) {
  // A page can hold other fields with these names, such as its filters.
  const prefix = useId()
  const idOf = (key: FieldKey) => `${prefix}-${key}`
  const [form, setForm] = useState<ItemForm>(() =>
    item ? formFromItem(item) : { ...emptyForm(), status: 'wishlist' },
  )
  const photos = usePhotos(item?.images ?? [])
  const shopPhoto = useShopPhoto()
  const lookup = useLookup<{ url: string }, LookupResponse>('/-/items/lookup')
  /** fields the lookup filled in and nobody changed since */
  const [filled, setFilled] = useState<ReadonlySet<FieldKey>>(new Set())
  const [error, setError] = useState<SaveError | null>(null)
  const [phase, setPhase] = useState<'idle' | 'photos' | 'saving'>('idle')
  const [dragging, setDragging] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const busy = useRef(false)
  const open = useRef(true)

  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])

  const working = phase !== 'idle'
  const set = <K extends FieldKey>(key: K, value: ItemForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setFilled((current) => new Set([...current].filter((other) => other !== key)))
  }

  const onFound = useEffectEvent(({ products: [product] }: LookupResponse) => {
    // Found while the wish is already being saved.
    if (!product || busy.current) return
    const offer = offerFrom(product)
    // What was typed stays; the shop only fills in the rest.
    const next = applyOffer(
      form,
      filled,
      offer,
      new Set(conflicts(form, emptyForm(), filled, offer)),
    )
    setForm(next.form)
    setFilled(next.filled)
    photos.setShopPhoto(shopPhoto ? (product.photoUrl ?? null) : null)
    toast.success('Details filled in. Check them, then save.')
  })
  useEffect(() => {
    if (lookup.state.phase === 'done') onFound(lookup.state.data)
  }, [lookup.state])

  const refuse = (message: string, field?: FieldKey) => {
    setError({ at: Date.now(), message, field })
    if (field) document.getElementById(idOf(field))?.focus()
  }

  const save = async () => {
    if (busy.current) return
    // A date typed halfway reads as empty and would be lost without a word.
    const date = formRef.current?.elements.namedItem('releaseOn')
    if (date instanceof HTMLInputElement && date.validity.badInput)
      return refuse(`${FIELD_LABEL.releaseOn}: finish it or clear it.`, 'releaseOn')
    const built = buildItemInput(form)
    if (!built.ok) return refuse(built.error, built.field)
    if (photos.photos.some((photo) => photo.error && !photo.shopUrl)) return refuse(PHOTOS_FAILED)

    busy.current = true
    setError(null)
    setPhase(photos.photos.some((photo) => !photo.image && !photo.error) ? 'photos' : 'saving')
    let problem: string
    try {
      const images = await photos.finished()
      if (!open.current) return // closed while waiting: nothing is saved
      if (images) {
        setPhase('saving')
        const { name, category, series, price, currency } = built.input
        const { quantity, storeUrl, releaseOn, notes } = built.input
        const result = item
          ? // Only the fields shown here: the rest, also the status, may have changed elsewhere.
            await updateItemAction(item.id, {
              name,
              category,
              series,
              price,
              currency,
              quantity,
              storeUrl,
              releaseOn,
              notes,
              images,
            })
          : await createItemAction({ ...built.input, images })
        if (result.ok) {
          if (open.current) onDone()
          return
        }
        problem = result.error
      } else {
        problem = PHOTOS_FAILED
      }
    } catch {
      problem = 'Could not reach the server. Your entries are still here; try again.'
    }
    busy.current = false
    setPhase('idle')
    refuse(problem)
  }

  const field = (key: FieldKey, control: ReactNode, hint?: string) => (
    <Field data-invalid={error?.field === key || undefined}>
      <FieldLabel htmlFor={idOf(key)}>
        {FIELD_LABEL[key]}
        {key === 'name' && <span className="text-destructive">*</span>}
        {hint && <span className="font-normal text-muted-foreground">{hint}</span>}
      </FieldLabel>
      {control}
    </Field>
  )
  const input = (key: TextKey, props: React.ComponentProps<'input'> = {}) => (
    <Input
      id={idOf(key)}
      name={key}
      autoComplete="off"
      value={form[key]}
      aria-invalid={error?.field === key || undefined}
      onChange={(event) => set(key, event.target.value)}
      {...props}
    />
  )

  const link = item ? null : readableLink(form.storeUrl)
  const nothing = lookup.state.phase === 'done' && lookup.state.data.products.length === 0

  return (
    <form
      ref={formRef}
      noValidate
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(!working)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(false)
        if (!working) photos.add(event.dataTransfer.files)
      }}
    >
      <div inert={working} className="grid min-w-0 gap-4">
        {field('name', input('name', { maxLength: 300, required: true }))}
        {field(
          'storeUrl',
          <div className="flex flex-wrap gap-2">
            {input('storeUrl', {
              type: 'url',
              inputMode: 'url',
              placeholder: 'https://…',
              className: 'min-w-48 flex-1',
            })}
            {link && (
              <Button
                type="button"
                variant="outline"
                className="animate-pop"
                disabled={lookup.running}
                onClick={() => void lookup.search({ url: link })}
              >
                {lookup.running ? <Spinner /> : <SearchIcon />}
                {lookup.running ? 'Reading…' : 'Get details'}
              </Button>
            )}
          </div>,
        )}
        {lookup.state.phase === 'error' && (
          <p role="alert" className="animate-shake text-sm text-destructive">
            {lookup.state.message}
          </p>
        )}
        {nothing && (
          <p role="status" className="animate-pop text-sm text-muted-foreground">
            No details found there. Fill them in below.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {field(
            'category',
            <ChoiceInput
              id={idOf('category')}
              choices={CATEGORY_CHOICES}
              placeholder="Choose a category"
              value={form.category}
              onChange={(value) => set('category', value as ItemForm['category'])}
            />,
          )}
          {field('series', input('series', { maxLength: 200 }))}
        </div>
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          {field('price', input('price', { inputMode: 'decimal' }), 'for one')}
          {field(
            'currency',
            <ChoiceInput
              id={idOf('currency')}
              choices={[...new Set([...CURRENCIES, form.currency])].map((value) => ({
                value,
                label: value,
              }))}
              value={form.currency}
              onChange={(value) => set('currency', value)}
            />,
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('quantity', input('quantity', { inputMode: 'numeric' }))}
          {field('releaseOn', input('releaseOn', { type: 'date' }), 'if upcoming')}
        </div>
        <PhotoField {...photos} dragging={dragging} />
        {field(
          'notes',
          <Textarea
            id={idOf('notes')}
            rows={3}
            value={form.notes}
            onChange={(event) => set('notes', event.target.value)}
          />,
        )}
      </div>
      {error && (
        <p key={error.at} role="alert" className="animate-shake text-sm text-destructive">
          {error.message}
        </p>
      )}
      {phase === 'photos' && (
        <p role="status" className="animate-pop text-sm text-muted-foreground">
          Saving as soon as the photos are uploaded…
        </p>
      )}
      <FormActions>
        {item && (
          <Button
            variant="ghost"
            nativeButton={false}
            render={<Link href={`/-/items/${item.id}/edit`} />}
          >
            All details
          </Button>
        )}
        <Button type="submit" disabled={working}>
          {working && <Spinner />}
          {item ? 'Save changes' : 'Add to wishlist'}
        </Button>
      </FormActions>
    </form>
  )
}
