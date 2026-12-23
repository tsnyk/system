'use client'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { Choice } from '../labels'

export function ChoiceInput({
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
