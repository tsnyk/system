'use client'

import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { setDateAction } from '../../actions/photos'
import { timeZones } from '../../dates'
import { formatCount } from '../../format'

const UNITS = [
  { value: 'minutes', label: 'Minutes', minutes: 1 },
  { value: 'hours', label: 'Hours', minutes: 60 },
  { value: 'days', label: 'Days', minutes: 1440 },
]

export interface DateDefaults {
  /** The time on the clock where it was taken, as Immich's localDateTime. */
  local?: string
  timeZone?: string | null
}

/** Sets when photos were taken, or moves all of them by the same time. */
export function DateDialog({
  open,
  onOpenChange,
  ids,
  defaults,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  ids: string[]
  defaults?: DateDefaults
  onDone: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change the date</DialogTitle>
          <DialogDescription>
            Of {formatCount(ids.length, 'item')}. The timeline follows.
          </DialogDescription>
        </DialogHeader>
        <DateForm
          ids={ids}
          defaults={defaults}
          onDone={() => {
            onOpenChange(false)
            onDone()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function DateForm({
  ids,
  defaults,
  onDone,
}: {
  ids: string[]
  defaults?: DateDefaults
  onDone: () => void
}) {
  const uid = useId()
  const [mode, setMode] = useState<'set' | 'shift'>('set')
  const [local, setLocal] = useState(defaults?.local?.slice(0, 16) ?? '')
  const [zone, setZone] = useState(
    defaults?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const [amount, setAmount] = useState('1')
  const [unit, setUnit] = useState('hours')
  const [direction, setDirection] = useState<'later' | 'earlier'>('later')
  const [pending, startTransition] = useTransition()

  const save = () =>
    startTransition(async () => {
      const minutes = Math.round(
        Math.abs(Number(amount)) * UNITS.find((item) => item.value === unit)!.minutes,
      )
      const result = await setDateAction(
        mode === 'set'
          ? { ids, local, timeZone: zone.trim() }
          : { ids, shiftMinutes: direction === 'later' ? minutes : -minutes },
      )
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success('Date changed')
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
      <Tabs value={mode} onValueChange={(value) => setMode(value as 'set' | 'shift')}>
        <TabsList className="w-full">
          <TabsTrigger value="set">One date</TabsTrigger>
          <TabsTrigger value="shift">Move by</TabsTrigger>
        </TabsList>
      </Tabs>
      {mode === 'set' ? (
        <>
          <Field>
            <FieldLabel htmlFor={`${uid}-date`}>Date and time</FieldLabel>
            <Input
              id={`${uid}-date`}
              type="datetime-local"
              required
              max="9999-12-31T23:59"
              value={local}
              onChange={(event) => setLocal(event.target.value)}
            />
            <FieldDescription>As the clock showed it where the photo was taken.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-zone`}>Time zone</FieldLabel>
            <Input
              id={`${uid}-zone`}
              list={`${uid}-zones`}
              required
              value={zone}
              onChange={(event) => setZone(event.target.value)}
              placeholder="Asia/Bangkok"
              autoComplete="off"
            />
            <datalist id={`${uid}-zones`}>
              {timeZones().map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
        </>
      ) : (
        <Field>
          <FieldLabel htmlFor={`${uid}-amount`}>Move every date by</FieldLabel>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)] gap-2">
            <Input
              id={`${uid}-amount`}
              type="number"
              min={1}
              step={1}
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <Choice label="Unit" value={unit} items={UNITS} onChange={setUnit} />
            <Choice
              label="Direction"
              value={direction}
              items={[
                { value: 'later', label: 'Later' },
                { value: 'earlier', label: 'Earlier' },
              ]}
              onChange={(value) => setDirection(value as 'later' | 'earlier')}
            />
          </div>
          <FieldDescription>For a camera whose clock was wrong.</FieldDescription>
        </Field>
      )}
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? 'Changing…' : 'Change date'}
        </Button>
      </DialogFooter>
    </form>
  )
}

function Choice({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string
  items: { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <Select items={items} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
