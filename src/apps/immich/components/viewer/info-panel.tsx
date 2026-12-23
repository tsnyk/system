'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  CalendarIcon,
  CameraIcon,
  CopyIcon,
  ImageIcon,
  LayersIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  ScanTextIcon,
  StarIcon,
  TagIcon,
  UserIcon,
  UsersIcon,
  XIcon,
} from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

import { untagPhotosAction, updatePhotosAction } from '../../actions/photos'
import {
  cameraLabel,
  exposureLabel,
  formatBytes,
  formatDuration,
  localDateTimeLabel,
  personName,
  placeLabel,
  shortDateLabel,
} from '../../format'
import { albumHref, personFaceSrc, personHref, thumbnailSrc } from '../../href'
import type { Asset, Face, OcrText } from '../../types'
import type { AssetDialog } from '../asset-dialogs'
import { detailsChanged } from '../events'
import type { Loaded } from './details'

/** Everything about a photo, and the places to change it. */
export function InfoPanel({
  loaded,
  canEdit,
  ratings,
  faces,
  texts,
  onDialog,
  onFaces,
  onAddFace,
}: {
  loaded: Loaded
  /** False for photos of someone else, and in the trash. */
  canEdit: boolean
  ratings: boolean
  faces: Face[]
  texts: OcrText[]
  onDialog: (dialog: AssetDialog) => void
  onFaces: () => void
  onAddFace?: () => void
}) {
  if (loaded.error) return <p className="text-sm text-neutral-300">{loaded.error}</p>
  const details = loaded.details
  if (!details) {
    return (
      <div className="grid gap-3" aria-busy aria-label="Loading details">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-12 animate-pulse rounded-[10px] bg-white/5 motion-reduce:animate-none"
          />
        ))}
      </div>
    )
  }
  const { asset, albums } = details
  const exif = asset.exifInfo
  const width = asset.width ?? exif?.exifImageWidth
  const height = asset.height ?? exif?.exifImageHeight
  const camera = cameraLabel(exif)
  const exposure = exposureLabel(exif)
  const place = placeLabel(exif)
  const at =
    typeof exif?.latitude === 'number' && typeof exif?.longitude === 'number'
      ? { latitude: exif.latitude, longitude: exif.longitude }
      : null
  const people = (asset.people ?? []).filter((person) => !person.isHidden)
  const tags = asset.tags ?? []

  return (
    <div className="grid gap-6 text-sm">
      <Description key={exif?.description ?? ''} asset={asset} canEdit={canEdit} />
      {(ratings || Boolean(exif?.rating)) && <Rating asset={asset} canEdit={canEdit} />}

      <dl className="grid gap-4">
        <Fact
          icon={CalendarIcon}
          label="Taken"
          onEdit={canEdit ? () => onDialog('date') : undefined}
          editLabel="Change the date"
        >
          {localDateTimeLabel(asset.localDateTime)}
          <Sub>
            {[exif?.timeZone, `added ${shortDateLabel(asset.createdAt)}`]
              .filter(Boolean)
              .join(' · ')}
          </Sub>
        </Fact>
        <Fact icon={ImageIcon} label="File">
          <span className="break-all">{asset.originalFileName}</span>
          <Sub>
            {[
              width && height ? `${width} × ${height}` : null,
              width && height && asset.type === 'IMAGE'
                ? `${((width * height) / 1e6).toFixed(1)} MP`
                : null,
              exif?.fileSizeInByte ? formatBytes(exif.fileSizeInByte) : null,
              formatDuration(asset.type === 'VIDEO' ? asset.duration : null),
              asset.originalMimeType?.split('/')[1]?.toUpperCase(),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Sub>
          {asset.originalPath && <Sub className="break-all">{asset.originalPath}</Sub>}
          {asset.isEdited && <Sub>Edited; the original is kept.</Sub>}
          {asset.isOffline && <Sub>The file is missing from its folder.</Sub>}
        </Fact>
        {(camera || exposure || exif?.lensModel) && (
          <Fact icon={CameraIcon} label="Camera">
            {camera ?? 'Unknown camera'}
            {exif?.lensModel && <Sub>{exif.lensModel}</Sub>}
            {exposure && <Sub>{exposure}</Sub>}
          </Fact>
        )}
        {(at || place || canEdit) && (
          <Fact
            icon={MapPinIcon}
            label="Place"
            onEdit={canEdit ? () => onDialog('place') : undefined}
            editLabel="Change the place"
          >
            {place ?? (at ? 'Unknown place' : <span className="text-neutral-400">No place</span>)}
            {at && (
              <Sub className="tabular-nums">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${at.latitude}&mlon=${at.longitude}#map=15/${at.latitude}/${at.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-3 hover:text-neutral-100"
                >
                  {at.latitude.toFixed(5)}, {at.longitude.toFixed(5)}
                  <span className="sr-only"> on OpenStreetMap</span>
                </a>
              </Sub>
            )}
          </Fact>
        )}
        {asset.owner && !canEdit && (
          <Fact icon={UserIcon} label="Owner">
            {asset.owner.name?.trim() || asset.owner.email}
          </Fact>
        )}
      </dl>

      {(people.length > 0 || onAddFace) && (
        <Section
          icon={UsersIcon}
          title="People"
          actions={
            <>
              {faces.length > 0 && (
                <SmallButton label="Show the faces" onClick={onFaces}>
                  <PencilIcon />
                </SmallButton>
              )}
              {onAddFace && (
                <SmallButton label="Add a face" onClick={onAddFace}>
                  <PlusIcon />
                </SmallButton>
              )}
            </>
          }
        >
          {people.length > 0 && (
            <ul className="flex flex-wrap gap-3">
              {people.map((person) => (
                <li key={person.id}>
                  <Link
                    href={personHref(person.id)}
                    className="flex w-16 flex-col items-center gap-1 rounded-[10px] p-1 text-center text-xs transition-colors duration-150 outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- our own proxy */}
                    <img
                      src={personFaceSrc(person.id, person.updatedAt)}
                      alt=""
                      className="size-12 rounded-full bg-white/10 object-cover"
                    />
                    <span className="line-clamp-2">{personName(person.name)}</span>
                    {ageLabel(person.birthDate, asset.localDateTime) && (
                      <span className="text-neutral-400">
                        {ageLabel(person.birthDate, asset.localDateTime)}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {(tags.length > 0 || canEdit) && (
        <Section
          icon={TagIcon}
          title="Tags"
          actions={
            canEdit && (
              <SmallButton label="Add tags" onClick={() => onDialog('tag')}>
                <PlusIcon />
              </SmallButton>
            )
          }
        >
          {tags.length > 0 && <Tags asset={asset} canEdit={canEdit} />}
        </Section>
      )}

      <Section
        icon={LayersIcon}
        title="Albums"
        actions={
          <SmallButton label="Add to an album" onClick={() => onDialog('album')}>
            <PlusIcon />
          </SmallButton>
        }
      >
        {albums.length > 0 && (
          <ul className="grid gap-1">
            {albums.map((album) => (
              <li key={album.id}>
                <Link
                  href={albumHref(album.id)}
                  className="flex items-center gap-3 rounded-[10px] p-1.5 transition-colors duration-150 outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring"
                >
                  {album.albumThumbnailAssetId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- our own proxy
                    <img
                      src={thumbnailSrc(album.albumThumbnailAssetId)}
                      alt=""
                      className="size-10 rounded-md object-cover"
                    />
                  ) : (
                    <span className="size-10 rounded-md bg-white/10" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate">{album.albumName}</span>
                    <span className="block text-xs text-neutral-400">{album.assetCount} items</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {texts.length > 0 && (
        <Section
          icon={ScanTextIcon}
          title="Text in the photo"
          actions={
            <SmallButton
              label="Copy the text"
              onClick={() =>
                navigator.clipboard.writeText(texts.map((item) => item.text).join('\n')).then(
                  () => toast.success('Text copied'),
                  () => toast.error('The browser did not allow copying.'),
                )
              }
            >
              <CopyIcon />
            </SmallButton>
          }
        >
          <p className="max-h-48 overflow-y-auto break-words whitespace-pre-line text-neutral-200 select-text">
            {texts.map((item) => item.text).join('\n')}
          </p>
        </Section>
      )}
    </div>
  )
}

/** "4 months", "7 years": how old someone was on the photo. */
export function ageLabel(birthDate: string | null | undefined, taken: string): string | null {
  if (!birthDate) return null
  const born = new Date(birthDate)
  const then = new Date(taken)
  let months =
    (then.getUTCFullYear() - born.getUTCFullYear()) * 12 + then.getUTCMonth() - born.getUTCMonth()
  if (then.getUTCDate() < born.getUTCDate()) months--
  if (!Number.isFinite(months) || months < 0) return null
  if (months < 24) return `${months} ${months === 1 ? 'month' : 'months'}`
  return `${Math.floor(months / 12)} years`
}

function Description({ asset, canEdit }: { asset: Asset; canEdit: boolean }) {
  const saved = asset.exifInfo?.description ?? ''
  const [text, setText] = useState(saved)
  const [pending, startTransition] = useTransition()
  if (!canEdit) return saved ? <p className="whitespace-pre-line">{saved}</p> : null
  const save = () =>
    startTransition(async () => {
      const description = text.trim()
      const result = await updatePhotosAction({ ids: [asset.id], change: { description } })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      detailsChanged([asset.id])
      toast.success('Description saved')
    })
  return (
    <div className="grid gap-2">
      <Textarea
        aria-label="Description"
        placeholder="Add a description"
        rows={2}
        maxLength={10_000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        className="border-white/10 bg-white/5 text-neutral-50 placeholder:text-neutral-400"
      />
      {text.trim() !== saved.trim() && (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => setText(saved)}>
            Cancel
          </Button>
          <Button size="sm" disabled={pending} onClick={save}>
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      )}
    </div>
  )
}

export async function rate(id: string, rating: number | null) {
  const result = await updatePhotosAction({ ids: [id], change: { rating } })
  if (result.ok) detailsChanged([id])
  else toast.error(result.error)
}

function Rating({ asset, canEdit }: { asset: Asset; canEdit: boolean }) {
  const rating = asset.exifInfo?.rating ?? 0
  const [pending, startTransition] = useTransition()
  return (
    <div role="group" aria-label={`${rating} of 5 stars`} className="-ml-2 flex">
      {[1, 2, 3, 4, 5].map((stars) => (
        <button
          key={stars}
          type="button"
          disabled={!canEdit || pending}
          aria-label={
            stars === rating ? 'Take the stars away' : `${stars} ${stars === 1 ? 'star' : 'stars'}`
          }
          aria-pressed={stars <= rating}
          onClick={() => startTransition(() => rate(asset.id, stars === rating ? null : stars))}
          className="flex size-10 items-center justify-center rounded-full outline-none enabled:hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring"
        >
          <StarIcon
            className={cn(
              'size-5',
              stars <= rating ? 'fill-current text-primary' : 'text-neutral-500',
            )}
          />
        </button>
      ))}
    </div>
  )
}

function Tags({ asset, canEdit }: { asset: Asset; canEdit: boolean }) {
  const [pending, startTransition] = useTransition()
  return (
    <ul className="flex flex-wrap gap-1.5">
      {(asset.tags ?? []).map((tag) => (
        <li
          key={tag.id}
          className="flex min-h-8 max-w-full items-center gap-1 rounded-full bg-white/10 py-0.5 pr-1 pl-3"
        >
          {tag.color && (
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: tag.color }}
            />
          )}
          <span className="truncate">{tag.value}</span>
          {canEdit ? (
            <button
              type="button"
              disabled={pending}
              aria-label={`Remove the tag ${tag.value}`}
              onClick={() =>
                startTransition(async () => {
                  const result = await untagPhotosAction({ ids: [asset.id], tagIds: [tag.id] })
                  if (result.ok) detailsChanged([asset.id])
                  else toast.error(result.error)
                })
              }
              className="touch-target relative flex size-6 shrink-0 items-center justify-center rounded-full outline-none hover:bg-white/15 focus-visible:ring-3 focus-visible:ring-ring"
            >
              <XIcon className="size-3.5" />
            </button>
          ) : (
            <span className="w-2" />
          )}
        </li>
      ))}
    </ul>
  )
}

function Section({
  icon: Icon,
  title,
  actions,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  actions?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <section className="grid gap-2">
      <div className="flex min-h-10 items-center gap-2 text-neutral-400">
        <h3 className="flex flex-1 items-center gap-2 text-xs font-medium tracking-wide uppercase">
          <Icon className="size-4" /> {title}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

function SmallButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} onClick={onClick}>
      {children}
    </Button>
  )
}

function Sub({ className, ...props }: React.ComponentProps<'span'>) {
  return <span className={cn('block text-xs text-neutral-400', className)} {...props} />
}

function Fact({
  icon: Icon,
  label,
  onEdit,
  editLabel = '',
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  onEdit?: () => void
  editLabel?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-neutral-400" aria-hidden />
      <div className="min-w-0 flex-1">
        <dt className="sr-only">{label}</dt>
        <dd>{children}</dd>
      </div>
      {onEdit && (
        <SmallButton label={editLabel} onClick={onEdit}>
          <PencilIcon />
        </SmallButton>
      )}
    </div>
  )
}
