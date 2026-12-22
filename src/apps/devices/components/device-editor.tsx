'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { ImagePlusIcon, Trash2Icon } from '@/components/icons'
import { FormActions, formLayoutClassName, FormSection } from '@/components/shell/page'
import { SuggestInput } from '@/components/suggest-input'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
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

import { createDeviceAction, refreshDevicesAction, updateDeviceAction } from '../actions'
import { photoSrc } from '../devices-href'
import {
  buildDeviceInput,
  CURRENCIES,
  emptyForm,
  FIELD_LABEL,
  formFromDevice,
  type DeviceForm,
  type FieldKey,
} from '../form'
import { KIND_CHOICES, STATUS_CHOICES, type Choice } from '../labels'
import type { Device, DeviceFacets, DeviceKind, DeviceStatus } from '../types'
import { DevicePhoto } from './device-photo'

type Phase = 'idle' | 'saving' | 'photo'
type SaveError = { message: string; field?: FieldKey }

const CURRENCY_CHOICES: Choice[] = CURRENCIES.map((code) => ({ value: code, label: code }))

/** Add or edit a device: one column of grouped cards. Only the name is required. */
export function DeviceEditor({ device, facets }: { device?: Device; facets: DeviceFacets }) {
  const router = useRouter()
  const [form, setForm] = useState<DeviceForm>(() =>
    device ? formFromDevice(device) : emptyForm(),
  )
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<SaveError | null>(null)
  const [photo, setPhoto] = useState<File | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // The preview of a chosen photo is let go when another is chosen, and on leaving.
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])
  const choosePhoto = (file: File | null) => {
    setPhoto(file)
    setPreview(file && URL.createObjectURL(file))
  }

  const set = <K extends FieldKey>(key: K, value: DeviceForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    if (error?.field === key) setError(null)
  }
  const fail = (message: string, field?: FieldKey) => {
    setError({ message, field })
    if (field) document.getElementById(field)?.focus()
    else toast.error(message)
  }
  const errorFor = (key: FieldKey) =>
    error?.field === key ? <FieldError>{error.message}</FieldError> : null

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (phase !== 'idle') return
    const built = buildDeviceInput(form)
    if (!built.ok) return fail(built.error, built.field)

    setPhase('saving')
    try {
      const result = device
        ? await updateDeviceAction(device.id, built.input)
        : await createDeviceAction(built.input)
      if (!result.ok) {
        setPhase('idle')
        const field = result.field && result.field in form ? (result.field as FieldKey) : undefined
        return fail(result.error, field)
      }
      const saved = result.data
      const photoFailed = await savePhoto(saved)
      toast.success(device ? 'Device saved.' : 'Device added.')
      if (photoFailed) toast.error(photoFailed)
      router.push(`/-/devices/${saved.id}`)
      router.refresh()
    } catch {
      setPhase('idle')
      fail('Could not reach the server. Try again.')
    }
  }

  /** The chosen photo, or its removal. Returns what went wrong, if anything. */
  async function savePhoto(saved: Device): Promise<string | null> {
    if (!photo && !(removePhoto && saved.photo)) return null
    setPhase('photo')
    try {
      let response: Response
      if (photo) {
        const body = new FormData()
        body.set('file', photo)
        response = await fetch(`/-/devices/photos/${saved.id}`, { method: 'PUT', body })
      } else {
        response = await fetch(`/-/devices/photos/${saved.id}`, { method: 'DELETE' })
      }
      if (response.ok) {
        await refreshDevicesAction()
        return null
      }
      const json = (await response.json().catch(() => null)) as { error?: string } | null
      return `The device was saved, but not its photo: ${json?.error ?? 'try again.'}`
    } catch {
      return 'The device was saved, but its photo could not be uploaded. Try again.'
    }
  }

  const shownPhoto = preview ?? (removePhoto || !device ? null : photoSrc(device))
  const busy = phase !== 'idle'

  const text = (key: FieldKey, props: React.ComponentProps<typeof Input> = {}) => (
    <Input
      id={key}
      value={form[key]}
      onChange={(event) => set(key, event.target.value)}
      aria-invalid={error?.field === key || undefined}
      {...props}
    />
  )
  const suggest = (key: FieldKey, suggestions: string[], placeholder?: string) => (
    <SuggestInput
      id={key}
      value={form[key]}
      onChange={(value) => set(key, value)}
      suggestions={suggestions}
      placeholder={placeholder}
    />
  )

  return (
    <form onSubmit={save} noValidate className={formLayoutClassName}>
      <FormSection title="Device" description="Only the name is required.">
        <Row label="Name" htmlFor="name" error={errorFor('name')}>
          {text('name', { required: true, maxLength: 200, placeholder: 'Work laptop' })}
        </Row>
        <Row label="Kind" htmlFor="kind">
          <ChoiceInput
            id="kind"
            choices={KIND_CHOICES}
            value={form.kind}
            onChange={(value) => set('kind', value as DeviceKind)}
          />
        </Row>
        <Row label="Status" htmlFor="status">
          <ChoiceInput
            id="status"
            choices={STATUS_CHOICES}
            value={form.status}
            onChange={(value) => set('status', value as DeviceStatus)}
          />
        </Row>
        <Row label="Manufacturer" htmlFor="manufacturer" error={errorFor('manufacturer')}>
          {suggest('manufacturer', facets.manufacturers, 'Lenovo, Apple, Samsung…')}
        </Row>
        <Row label="Model" htmlFor="model" error={errorFor('model')}>
          {text('model', { maxLength: 200, placeholder: 'ThinkPad X1 Carbon Gen 12' })}
        </Row>
        <Row label="Serial number" htmlFor="serialNumber" error={errorFor('serialNumber')}>
          {text('serialNumber', { maxLength: 200, className: 'font-mono', autoComplete: 'off' })}
        </Row>
      </FormSection>

      <FormSection title="Photo" description="JPEG, PNG, WebP, AVIF or GIF, up to 15 MB.">
        <div className="flex flex-wrap items-center gap-4">
          <DevicePhoto
            src={shownPhoto}
            kind={form.kind}
            name={form.name}
            className="size-24 rounded-xl"
          />
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null
                choosePhoto(file)
                if (file) setRemovePhoto(false)
                event.target.value = ''
              }}
            />
            <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
              <ImagePlusIcon /> {shownPhoto ? 'Change photo' : 'Choose photo'}
            </Button>
            {shownPhoto && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  choosePhoto(null)
                  setRemovePhoto(true)
                }}
              >
                <Trash2Icon /> Remove
              </Button>
            )}
          </div>
        </div>
      </FormSection>

      <FormSection title="System">
        <Row label="Operating system" htmlFor="os" error={errorFor('os')}>
          {suggest('os', facets.os, 'Windows, macOS, Android…')}
        </Row>
        <Row label="Version" htmlFor="osVersion" error={errorFor('osVersion')}>
          {text('osVersion', { maxLength: 100, placeholder: '24H2' })}
        </Row>
        <Row label="Hostname" htmlFor="hostname" error={errorFor('hostname')}>
          {text('hostname', {
            maxLength: 253,
            className: 'font-mono',
            autoComplete: 'off',
            spellCheck: false,
          })}
        </Row>
        <Row label="Processor" htmlFor="cpu" error={errorFor('cpu')}>
          {text('cpu', { maxLength: 200, placeholder: 'Intel Core Ultra 7 155U' })}
        </Row>
        <Row label="Memory" htmlFor="ram" error={errorFor('ram')}>
          {text('ram', { maxLength: 100, placeholder: '16 GB' })}
        </Row>
        <Row label="Storage" htmlFor="storage" error={errorFor('storage')}>
          {text('storage', { maxLength: 200, placeholder: '1 TB SSD' })}
        </Row>
      </FormSection>

      <FormSection title="Network">
        <Row
          label="IP addresses"
          htmlFor="ipAddresses"
          description="One per line. IPv4 or IPv6."
          error={errorFor('ipAddresses')}
        >
          <ListArea
            id="ipAddresses"
            form={form}
            set={set}
            invalid={error?.field === 'ipAddresses'}
          />
        </Row>
        <Row
          label="MAC addresses"
          htmlFor="macAddresses"
          description="One per line, like AA:BB:CC:DD:EE:FF."
          error={errorFor('macAddresses')}
        >
          <ListArea
            id="macAddresses"
            form={form}
            set={set}
            invalid={error?.field === 'macAddresses'}
          />
        </Row>
      </FormSection>

      <FormSection title="Purchase">
        <Row label="Purchase date" htmlFor="purchasedOn" error={errorFor('purchasedOn')}>
          {text('purchasedOn', { type: 'date' })}
        </Row>
        <Row label="Price" htmlFor="price" error={errorFor('price')}>
          <div className="flex gap-2">
            {text('price', {
              inputMode: 'decimal',
              placeholder: '32900',
              className: 'min-w-0 flex-1',
            })}
            <div className="w-28 shrink-0">
              <ChoiceInput
                id="currency"
                label={FIELD_LABEL.currency}
                choices={CURRENCY_CHOICES}
                value={form.currency}
                onChange={(value) => set('currency', value)}
              />
            </div>
          </div>
        </Row>
        <Row label="Shop" htmlFor="shop" error={errorFor('shop')}>
          {suggest('shop', facets.shops)}
        </Row>
        <Row label="Warranty until" htmlFor="warrantyUntil" error={errorFor('warrantyUntil')}>
          {text('warrantyUntil', { type: 'date' })}
        </Row>
      </FormSection>

      <FormSection title="Where and who">
        <Row label="Location" htmlFor="location" error={errorFor('location')}>
          {suggest('location', facets.locations, 'Desk, living room, office…')}
        </Row>
        <Row label="Owner" htmlFor="owner" error={errorFor('owner')}>
          {suggest('owner', facets.owners)}
        </Row>
        <Row
          label="Tags"
          htmlFor="tags"
          description="Separated by commas."
          error={errorFor('tags')}
        >
          {text('tags', { placeholder: 'work, travel' })}
        </Row>
      </FormSection>

      <FormSection title="More">
        <Row label="Notes" htmlFor="notes" error={errorFor('notes')}>
          <Textarea
            id="notes"
            rows={4}
            maxLength={20_000}
            value={form.notes}
            onChange={(event) => set('notes', event.target.value)}
          />
        </Row>
        <Row
          label="Device key"
          htmlFor="key"
          description="For a device that reports itself through the API, such as its serial number or hostname. Unique."
          error={errorFor('key')}
        >
          {text('key', {
            maxLength: 200,
            className: 'font-mono',
            autoComplete: 'off',
            spellCheck: false,
          })}
        </Row>
        <Row
          label="More specs"
          htmlFor="specs"
          description='Anything else, as a JSON object: {"gpu": "RTX 4070", "screen": "14 inch"}'
          error={errorFor('specs')}
        >
          <Textarea
            id="specs"
            rows={5}
            spellCheck={false}
            className="font-mono text-xs"
            value={form.specs}
            onChange={(event) => set('specs', event.target.value)}
            aria-invalid={error?.field === 'specs' || undefined}
          />
        </Row>
      </FormSection>

      {error && !error.field && (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      )}
      <FormActions>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link href={device ? `/-/devices/${device.id}` : '/-/devices'} />}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Spinner />}
          {phase === 'photo' ? 'Uploading photo…' : device ? 'Save device' : 'Add device'}
        </Button>
      </FormActions>
    </form>
  )
}

function Row({
  label,
  htmlFor,
  description,
  error,
  children,
}: {
  label: string
  htmlFor: string
  description?: string
  error?: ReactNode
  children: ReactNode
}) {
  return (
    <Field>
      <FieldLabel htmlFor={htmlFor}>{label}</FieldLabel>
      {children}
      {description && <FieldDescription>{description}</FieldDescription>}
      {error}
    </Field>
  )
}

function ListArea({
  id,
  form,
  set,
  invalid,
}: {
  id: 'ipAddresses' | 'macAddresses'
  form: DeviceForm
  set: (key: FieldKey, value: string) => void
  invalid: boolean
}) {
  return (
    <Textarea
      id={id}
      rows={2}
      spellCheck={false}
      autoComplete="off"
      className="font-mono"
      value={form[id]}
      onChange={(event) => set(id, event.target.value)}
      aria-invalid={invalid || undefined}
    />
  )
}

function ChoiceInput({
  id,
  label,
  choices,
  value,
  onChange,
}: {
  id: string
  label?: string
  choices: Choice[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select items={choices} value={value} onValueChange={(next) => next !== null && onChange(next)}>
      <SelectTrigger id={id} aria-label={label} className="w-full">
        <SelectValue />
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
