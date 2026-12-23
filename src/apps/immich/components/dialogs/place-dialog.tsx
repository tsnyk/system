'use client'

import { useDeferredValue, useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { MapPinIcon } from '@/components/icons'
import { SearchField } from '@/components/shell/page'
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

import { setPlaceAction } from '../../actions/photos'
import { parseCoordinates } from '../../dates'
import { formatCount } from '../../format'
import { dataUrl } from '../../href'
import type { Place } from '../../types'
import { useData } from '../use-data'
import { rowClass } from './album-dialog'

/** Says where photos were taken: by the name of a town, or by coordinates. */
export function PlaceDialog({
  open,
  onOpenChange,
  ids,
  coordinates = '',
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  ids: string[]
  coordinates?: string
  onDone: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change the place</DialogTitle>
          <DialogDescription>Of {formatCount(ids.length, 'item')}.</DialogDescription>
        </DialogHeader>
        <PlaceForm
          ids={ids}
          coordinates={coordinates}
          onDone={() => {
            onOpenChange(false)
            onDone()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function PlaceForm({
  ids,
  coordinates,
  onDone,
}: {
  ids: string[]
  coordinates: string
  onDone: () => void
}) {
  const uid = useId()
  const [text, setText] = useState('')
  const [where, setWhere] = useState(coordinates)
  const [pending, startTransition] = useTransition()
  const name = useDeferredValue(text.trim())
  const { data, error } = useData<Place[]>(name.length > 1 ? dataUrl('places', { name }) : null)
  const point = parseCoordinates(where)

  const save = () =>
    startTransition(async () => {
      if (!point) return
      const result = await setPlaceAction({ ids, ...point })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success('Place changed')
      onDone()
    })

  return (
    <form
      className="grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <div className="grid min-w-0 gap-2">
        <SearchField
          aria-label="Find a town"
          placeholder="Find a town"
          value={text}
          maxLength={200}
          onChange={(event) => setText(event.target.value)}
        />
        {error && <p className="text-destructive">{error}</p>}
        {data && (
          <div className="-mx-2 grid max-h-[30dvh] content-start gap-0.5 overflow-y-auto overscroll-contain">
            {data.map((place) => (
              <button
                key={`${place.latitude},${place.longitude},${place.name}`}
                type="button"
                className={rowClass}
                onClick={() => {
                  setWhere(`${place.latitude}, ${place.longitude}`)
                  setText('')
                }}
              >
                <MapPinIcon className="size-5 shrink-0 text-muted-foreground" />
                <span className="grid min-w-0">
                  <span className="truncate font-medium">{place.name}</span>
                  <span className="truncate type-caption text-muted-foreground">
                    {[place.admin2name, place.admin1name].filter(Boolean).join(', ')}
                  </span>
                </span>
              </button>
            ))}
            {data.length === 0 && <p className="px-2 py-3 text-muted-foreground">Not found.</p>}
          </div>
        )}
      </div>
      <Field>
        <FieldLabel htmlFor={`${uid}-where`}>Latitude, longitude</FieldLabel>
        <Input
          id={`${uid}-where`}
          value={where}
          onChange={(event) => setWhere(event.target.value)}
          placeholder="13.7563, 100.5018"
          aria-invalid={where.trim() !== '' && !point}
          autoComplete="off"
        />
        <FieldDescription>
          Pick a town above, or paste coordinates from any map. Immich moves the time zone along.
        </FieldDescription>
      </Field>
      <DialogFooter>
        <Button type="submit" disabled={pending || !point}>
          {pending ? 'Changing…' : 'Change place'}
        </Button>
      </DialogFooter>
    </form>
  )
}
