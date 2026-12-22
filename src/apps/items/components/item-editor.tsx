'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { toast } from 'sonner'

import { SmoothDetails } from '@/components/smooth-details'
import { CheckIcon } from '@/components/icons'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'

import { createItemAction, updateItemAction } from '../actions'
import {
  buildItemInput,
  CURRENCIES,
  DEFAULT_STORE,
  emptyForm,
  FIELD_LABEL,
  formFromItem,
  nextForm,
  type FieldKey,
  type ItemForm,
} from '../form'
import { CATEGORY_CHOICES, CONDITION_CHOICES, STATUS_CHOICES, type Choice } from '../labels'
import type { Item, ItemFacets } from '../types'

import { PhotoField } from './photo-field'
import { ListInput, SuggestInput } from '@/components/suggest-input'
import { useLeaveGuard } from './use-leave-guard'
import { usePhotos } from './use-photos'

/** `at` tells apart two errors with the same message, so that each one shakes. */
type SaveError = { at: number; message: string; field?: FieldKey }
type Phase = 'idle' | 'photos' | 'saving' | 'saved'

const CONDITIONS: Choice[] = [{ value: '', label: 'Not set' }, ...CONDITION_CHOICES]
const PHOTOS_FAILED = 'Some photos were not uploaded. Try them again or remove them, then save.'

/** Opens the details around a field, if they are closed, and goes to it. */
function goToField(field: FieldKey) {
  const element = document.getElementById(field)
  const details = element?.closest('details')
  if (details) details.open = true
  element?.focus()
}

/** Adds items, or edits `item`. */
export function ItemEditor({ item, facets }: { item?: Item; facets: ItemFacets }) {
  const router = useRouter()
  const [initial, setInitial] = useState<ItemForm>(() => (item ? formFromItem(item) : emptyForm()))
  const [form, setForm] = useState(initial)
  const photos = usePhotos(item?.images ?? [])
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<SaveError | null>(null)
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

  const savedFiles = (item?.images ?? []).map((image) => image.file).join()
  const files = photos.photos.map((photo) => photo.image?.file ?? photo.key).join()
  const changed = files !== savedFiles || JSON.stringify(form) !== JSON.stringify(initial)
  const uploading = photos.photos.some((photo) => !photo.image && !photo.error)
  const guard = useLeaveGuard(changed && phase !== 'saved')

  const set = <K extends FieldKey>(key: K, value: ItemForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const refuse = (message: string, field?: FieldKey) => {
    setError({ at: Date.now(), message, field })
    if (field) goToField(field)
  }

  const save = async (another: boolean) => {
    if (busy.current) return
    // A date typed halfway reads as empty and would be lost without a word.
    const unfinished = [...(formRef.current?.elements ?? [])].find(
      (element) => element instanceof HTMLInputElement && element.validity.badInput,
    )
    if (unfinished) {
      const field = unfinished.id as FieldKey
      return refuse(`${FIELD_LABEL[field]}: finish it or clear it.`, field)
    }
    const built = buildItemInput(form)
    if (!built.ok) return refuse(built.error, built.field)
    if (photos.photos.some((photo) => photo.error)) return refuse(PHOTOS_FAILED)

    busy.current = true
    setError(null)
    setPhase(uploading ? 'photos' : 'saving')
    let problem: string
    try {
      const images = await photos.finished()
      if (!open.current) return // left while waiting: nothing is saved
      if (images) {
        setPhase('saving')
        const input = { ...built.input, images }
        const result = item ? await updateItemAction(item.id, input) : await createItemAction(input)
        if (result.ok) {
          toast.success(item ? 'Changes saved.' : `“${built.input.name}” added.`)
          if (!open.current) return
          if (another) startNext()
          else {
            setPhase('saved')
            router.push(`/-/items/${item?.id ?? result.data.id}`)
          }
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

  const startNext = () => {
    busy.current = false
    const next = nextForm(form)
    // Rendered at once: nothing in the form can take the focus while it is saving.
    flushSync(() => {
      setInitial(next)
      setForm(next)
      photos.clear()
      setPhase('idle')
    })
    document.getElementById('add-photos')?.focus()
  }

  const field = (
    key: FieldKey,
    control: ReactNode,
    options: { wide?: boolean; hint?: string } = {},
  ) => (
    <Field
      key={key}
      data-invalid={error?.field === key || undefined}
      className={options.wide ? 'sm:col-span-2' : undefined}
    >
      <FieldLabel htmlFor={key}>
        {FIELD_LABEL[key]}
        {key === 'name' && <span className="text-destructive">*</span>}
        {options.hint && <span className="font-normal text-muted-foreground">{options.hint}</span>}
      </FieldLabel>
      {control}
    </Field>
  )
  type InputKey = {
    [K in FieldKey]: ItemForm[K] extends string ? (string extends ItemForm[K] ? K : never) : never
  }[FieldKey]
  const input = (key: InputKey, props: React.ComponentProps<'input'> = {}) => (
    <Input
      id={key}
      value={form[key]}
      aria-invalid={error?.field === key || undefined}
      onChange={(event) => set(key, event.target.value)}
      {...props}
    />
  )
  const suggest = (key: InputKey, suggestions: string[]) => (
    <SuggestInput
      id={key}
      value={form[key]}
      onChange={(value) => set(key, value)}
      suggestions={suggestions}
    />
  )
  const releaseDate = field('releaseOn', input('releaseOn', { type: 'date' }), {
    hint: 'or expected arrival',
  })
  const preordered = form.status === 'preordered'
  const working = phase !== 'idle'

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save(false)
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
      <Card>
        <CardContent className="grid gap-6" inert={working}>
          <PhotoField {...photos} dragging={dragging} />
          <div className="grid gap-4 sm:grid-cols-2">
            {field('name', input('name', { maxLength: 300 }), { wide: true })}
            {field(
              'category',
              <ChoiceInput
                id="category"
                choices={CATEGORY_CHOICES}
                placeholder="Choose a category"
                value={form.category}
                onChange={(value) => set('category', value as ItemForm['category'])}
              />,
            )}
            {field(
              'status',
              <ChoiceInput
                id="status"
                choices={STATUS_CHOICES}
                value={form.status}
                onChange={(value) => set('status', value as ItemForm['status'])}
              />,
            )}
            {field('series', suggest('series', facets.series))}
            {field(
              'characters',
              <ListInput
                id="characters"
                value={form.characters}
                onChange={(value) => set('characters', value)}
                suggestions={facets.characters}
              />,
              { hint: 'separate with a comma' },
            )}
            {field('store', suggest('store', [...new Set([...facets.stores, DEFAULT_STORE])]))}
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              {field('price', input('price', { inputMode: 'decimal' }), { hint: 'for one' })}
              {field(
                'currency',
                <ChoiceInput
                  id="currency"
                  choices={[...new Set([...CURRENCIES, form.currency])].map((value) => ({
                    value,
                    label: value,
                  }))}
                  value={form.currency}
                  onChange={(value) => set('currency', value)}
                />,
              )}
            </div>
            {field('quantity', input('quantity', { inputMode: 'numeric' }))}
            {field('purchasedOn', input('purchasedOn', { type: 'date' }))}
            {preordered && releaseDate}
          </div>
          {/* The extra room keeps focus rings from being cut off. */}
          <SmoothDetails open={Boolean(item)} className="-mx-1">
            <summary className="cursor-pointer px-1 text-sm font-medium">More details</summary>
            <div className="grid gap-4 px-1 pt-4 pb-1 sm:grid-cols-2">
              {field('brand', suggest('brand', facets.brands))}
              {field(
                'condition',
                <ChoiceInput
                  id="condition"
                  choices={CONDITIONS}
                  value={form.condition}
                  onChange={(value) => set('condition', value as ItemForm['condition'])}
                />,
              )}
              {!preordered && releaseDate}
              {field('location', suggest('location', facets.locations), { hint: 'shelf, box…' })}
              {field('orderNumber', input('orderNumber'))}
              {field('barcode', input('barcode', { inputMode: 'numeric' }))}
              {field(
                'storeUrl',
                input('storeUrl', { type: 'url', inputMode: 'url', placeholder: 'https://…' }),
                { wide: true },
              )}
              {field(
                'tags',
                <ListInput
                  id="tags"
                  value={form.tags}
                  onChange={(value) => set('tags', value)}
                  suggestions={facets.tags}
                />,
                { wide: true, hint: 'separate with a comma' },
              )}
              {field(
                'notes',
                <Textarea
                  id="notes"
                  rows={4}
                  value={form.notes}
                  onChange={(event) => set('notes', event.target.value)}
                />,
                { wide: true },
              )}
            </div>
          </SmoothDetails>
        </CardContent>
        <CardFooter className="flex-wrap justify-end gap-2">
          {error && (
            <p
              key={error.at}
              role="alert"
              className="mr-auto animate-shake text-sm text-destructive"
            >
              {error.message}
            </p>
          )}
          {phase === 'photos' && (
            <p role="status" className="mr-auto animate-pop text-sm text-muted-foreground">
              Saving as soon as the photos are uploaded…
            </p>
          )}
          <Button
            variant="ghost"
            nativeButton={false}
            render={<Link href={item ? `/-/items/${item.id}` : '/-/items'} />}
          >
            Cancel
          </Button>
          {!item && (
            <Button
              type="button"
              variant="outline"
              disabled={working}
              onClick={() => void save(true)}
            >
              Save and add another
            </Button>
          )}
          <Button type="submit" disabled={working}>
            {phase === 'saved' ? <CheckIcon className="animate-pop" /> : working && <Spinner />}
            {item ? 'Save changes' : 'Save item'}
          </Button>
        </CardFooter>
      </Card>

      <AlertDialog open={guard.href !== null} onOpenChange={(next) => !next && guard.stay()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              {uploading
                ? 'Photos are still uploading. They and your entries will be lost.'
                : 'What you entered here will be lost.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay here</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                if (guard.href) router.push(guard.href)
                guard.stay()
              }}
            >
              Leave
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  )
}

function ChoiceInput({
  id,
  choices,
  value,
  onChange,
  placeholder,
}: {
  id: string
  choices: Choice[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  // Without a choice of its own, '' means that nothing is chosen yet.
  const known = choices.some((choice) => choice.value === value)
  return (
    <Select
      items={choices}
      value={known ? value : null}
      onValueChange={(next) => next !== null && onChange(next)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
