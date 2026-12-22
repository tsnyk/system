'use client'

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

import { KIND_LABEL } from '../labels'
import { CATEGORY_KINDS, type Category } from '../types'

export type CategoryOption = Pick<Category, 'id' | 'name' | 'kind'>

/** The categories by kind, and "No category". */
export function CategorySelect({
  id,
  label,
  categories,
  value,
  onChange,
  disabled,
  size,
  className,
}: {
  id?: string
  label?: string
  categories: CategoryOption[]
  value: number | null
  onChange: (value: number | null) => void
  disabled?: boolean
  size?: 'sm' | 'default'
  className?: string
}) {
  const items = [
    { value: 'none', label: 'No category' },
    ...categories.map((category) => ({ value: String(category.id), label: category.name })),
  ]
  return (
    <Select
      items={items}
      value={value === null ? 'none' : String(value)}
      disabled={disabled}
      onValueChange={(next) => next !== null && onChange(next === 'none' ? null : Number(next))}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        size={size}
        className={cn(value === null && 'text-muted-foreground', className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value="none">No category</SelectItem>
        </SelectGroup>
        {CATEGORY_KINDS.map((kind) => {
          const group = categories.filter((category) => category.kind === kind)
          return (
            group.length > 0 && (
              <SelectGroup key={kind}>
                <SelectLabel>{KIND_LABEL[kind]}</SelectLabel>
                {group.map((category) => (
                  <SelectItem key={category.id} value={String(category.id)}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )
          )
        })}
      </SelectContent>
    </Select>
  )
}
