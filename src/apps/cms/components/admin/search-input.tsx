'use client'

import { SearchIcon, XIcon } from '@/components/icons'
import { useEffect, useRef, useState } from 'react'

import { searchBarClassName } from '@/components/shell/page'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { useListParams } from '@/hooks/use-list-params'
import { cn } from '@/lib/utils'

/** Debounced search box bound to the `q` URL parameter. */
export function SearchInput({ placeholder = 'Search…', className }: { placeholder?: string; className?: string }) {
  const { searchParams, setParams, isPending } = useListParams()
  const current = searchParams.get('q') ?? ''
  const [value, setValue] = useState(current)
  const latest = useRef(current)

  // Keep in sync when the URL changes elsewhere (back button, "clear filters").
  useEffect(() => {
    if (current !== latest.current) {
      latest.current = current
      setValue(current)
    }
  }, [current])

  useEffect(() => {
    if (value.trim() === latest.current) return
    const timer = window.setTimeout(() => {
      latest.current = value.trim()
      setParams({ q: value.trim() || null })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [value, setParams])

  return (
    <InputGroup className={cn(searchBarClassName, 'w-full sm:w-64', className)}>
      <InputGroupAddon>
        {isPending ? <Spinner /> : <SearchIcon className="animate-pop" />}
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        maxLength={100}
        onChange={(event) => setValue(event.target.value)}
      />
      {value && (
        <InputGroupAddon align="inline-end" className="animate-pop">
          <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setValue('')}>
            <XIcon />
          </InputGroupButton>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}
