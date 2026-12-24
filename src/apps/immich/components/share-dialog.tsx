'use client'

import { useId, useState, type FormEvent } from 'react'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { LinkIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'

import { createLinkAction, updateLinkAction } from '../actions/shared-links'
import { formatCount } from '../format'
import type { SharedLinkView } from '../server/shared-links'

export type ShareTarget = { assetIds: string[] } | { albumId: string }

/** Makes a link that shows these photos, or this album, to anyone who has it. */
export function ShareDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: ShareTarget
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={contentClass}>
        <DialogHeader>
          <DialogTitle>Share with a link</DialogTitle>
          <DialogDescription>
            {'albumId' in target
              ? 'Anyone with the link sees this album.'
              : `Anyone with the link sees ${formatCount(target.assetIds.length, 'item')}.`}
          </DialogDescription>
        </DialogHeader>
        <LinkForm target={target} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** The same choices for a link that is already there. */
export function EditLinkDialog({
  link,
  onClose,
}: {
  link: SharedLinkView | null
  onClose: () => void
}) {
  return (
    <Dialog open={link !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={contentClass}>
        <DialogHeader>
          <DialogTitle>Edit link</DialogTitle>
          <DialogDescription>
            The address stays the same unless you change it here.
          </DialogDescription>
        </DialogHeader>
        {link && <LinkForm key={link.id} link={link} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

const contentClass = 'max-h-[calc(100dvh-2rem-var(--safe-top)-var(--safe-bottom))] overflow-y-auto'

const HOUR = 3_600_000
const EXPIRIES = [
  { value: 'never', label: 'Never', ms: 0 },
  { value: '30m', label: '30 minutes', ms: HOUR / 2 },
  { value: '1h', label: '1 hour', ms: HOUR },
  { value: '1d', label: '1 day', ms: 24 * HOUR },
  { value: '7d', label: '7 days', ms: 7 * 24 * HOUR },
  { value: '30d', label: '30 days', ms: 30 * 24 * HOUR },
  { value: '90d', label: '3 months', ms: 90 * 24 * HOUR },
  { value: '1y', label: '1 year', ms: 365 * 24 * HOUR },
  { value: 'date', label: 'Choose a date…', ms: 0 },
]

type LinkFormProps = { onClose: () => void } & (
  { target: ShareTarget; link?: undefined } | { link: SharedLinkView; target?: undefined }
)

function LinkForm({ target, link, onClose }: LinkFormProps) {
  const id = useId()
  const [description, setDescription] = useState(link?.description ?? '')
  const [password, setPassword] = useState('')
  const [removePassword, setRemovePassword] = useState(false)
  const [slug, setSlug] = useState(link?.slug ?? '')
  const [expiry, setExpiry] = useState(link?.expiresAt ? 'keep' : 'never')
  const [date, setDate] = useState('')
  const [allowDownload, setAllowDownload] = useState(link?.allowDownload ?? true)
  const [allowUpload, setAllowUpload] = useState(link?.allowUpload ?? false)
  const [showMetadata, setShowMetadata] = useState(link?.showMetadata ?? true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [made, setMade] = useState<SharedLinkView | null>(null)

  const choices = link?.expiresAt
    ? [{ value: 'keep', label: `On ${dateTime(link.expiresAt)}`, ms: 0 }, ...EXPIRIES]
    : EXPIRIES

  /** Undefined: leave it as it is. */
  const expiresAt = (): string | null | undefined => {
    if (expiry === 'keep') return undefined
    if (expiry === 'never') return null
    if (expiry === 'date') return new Date(date).toISOString()
    return new Date(Date.now() + EXPIRIES.find((e) => e.value === expiry)!.ms).toISOString()
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    // The dialog sits inside other forms' React trees.
    event.stopPropagation()
    if (saving) return
    if (expiry === 'date' && !date) return setError('Choose the date the link ends.')
    setSaving(true)
    setError(null)
    const common = { description, slug, allowDownload, allowUpload, showMetadata }
    try {
      const result = link
        ? await updateLinkAction({
            ...common,
            id: link.id,
            expiresAt: expiresAt(),
            password: password || (removePassword ? null : undefined),
          })
        : await createLinkAction({ ...common, password, expiresAt: expiresAt(), target })
      if (!result.ok) setError(result.error)
      else if (link) {
        toast.success('Link saved')
        onClose()
      } else setMade(result.data)
    } catch {
      setError('Could not reach the server. Try again.')
    }
    setSaving(false)
  }

  if (made) return <LinkResult link={made} onClose={onClose} />

  return (
    <form onSubmit={save} className="grid min-w-0 gap-5">
      <Field>
        <FieldLabel htmlFor={`${id}-description`}>Description</FieldLabel>
        <Input
          id={`${id}-description`}
          value={description}
          maxLength={1000}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-password`}>Password</FieldLabel>
        <div className="flex gap-2">
          <Input
            id={`${id}-password`}
            type="password"
            autoComplete="new-password"
            value={password}
            maxLength={200}
            placeholder={link?.hasPassword && !removePassword ? 'Unchanged' : 'None'}
            onChange={(event) => setPassword(event.target.value)}
          />
          {link?.hasPassword && !password && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setRemovePassword((value) => !value)}
            >
              {removePassword ? 'Keep' : 'Remove'}
            </Button>
          )}
        </div>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-slug`}>Own address</FieldLabel>
        <Input
          id={`${id}-slug`}
          value={slug}
          maxLength={100}
          pattern="[A-Za-z0-9_\-]*"
          title="Letters, digits, - and _"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="summer-2026"
          onChange={(event) => setSlug(event.target.value)}
        />
        <FieldDescription>Optional. Easy to read, but also easier to guess.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-expiry`}>Ends</FieldLabel>
        <Select items={choices} value={expiry} onValueChange={(value) => value && setExpiry(value)}>
          <SelectTrigger id={`${id}-expiry`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {choices.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {expiry === 'date' && (
          <Input
            type="datetime-local"
            aria-label="Date and time the link ends"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        )}
      </Field>
      <div className="grid gap-1">
        <Choice label="Show details" checked={showMetadata} onChange={setShowMetadata}>
          Date, place and camera
        </Choice>
        <Choice
          label="Allow download"
          checked={allowDownload && showMetadata}
          disabled={!showMetadata}
          onChange={setAllowDownload}
        >
          {showMetadata ? 'The original files' : 'Needs “Show details”: originals contain them'}
        </Choice>
        <Choice label="Allow upload" checked={allowUpload} onChange={setAllowUpload}>
          Visitors can add their own photos
        </Choice>
      </div>
      <DialogFooter className="items-center">
        {error && (
          <p role="alert" className="mr-auto animate-shake text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving} className="max-sm:w-full">
          {saving ? <Spinner /> : !link && <LinkIcon />} {link ? 'Save' : 'Create link'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function Choice({
  label,
  checked,
  disabled,
  onChange,
  children,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  children: string
}) {
  const id = useId()
  return (
    <div className="flex min-h-12 items-center justify-between gap-4">
      <label htmlFor={id} className="grid flex-1 cursor-pointer gap-0.5">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{children}</span>
      </label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  )
}

function LinkResult({ link, onClose }: { link: SharedLinkView; onClose: () => void }) {
  return (
    <div className="grid min-w-0 gap-4">
      <LinkAddress link={link} />
      <DialogFooter>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </div>
  )
}

/** The address with a copy button, and what is missing when Immich does not know it completely. */
export function LinkAddress({ link }: { link: SharedLinkView }) {
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 gap-2">
        <Input
          readOnly
          aria-label="Link"
          value={link.address}
          onFocus={(event) => event.target.select()}
        />
        <CopyButton value={link.address} label="Copy link" />
      </div>
      {!link.complete && (
        <p className="text-sm text-muted-foreground">
          Immich does not know its public address, so this is only the end of the link. Put the
          address of your Immich in front, or set “External domain” in Immich’s server settings.
        </p>
      )}
    </div>
  )
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
