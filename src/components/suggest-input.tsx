'use client'

import { Autocomplete } from '@base-ui/react/autocomplete'
import { Fragment } from 'react'

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'

import { addToList, typeIntoList, type ListValue } from '@/lib/list-value'

/** Nothing to suggest: no empty popup. */
const POPUP = 'data-empty:hidden'

const suggestion = (value: string) => (
  <ComboboxItem key={value} value={value}>
    <span className="wrap-anywhere">{value}</span>
  </ComboboxItem>
)

/** A text field that suggests values used before. Any other text is fine too. */
export function SuggestInput({
  id,
  value,
  onChange,
  suggestions,
  placeholder,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  suggestions: string[]
  placeholder?: string
}) {
  return (
    <Autocomplete.Root items={suggestions} value={value} onValueChange={onChange} openOnInputClick>
      <Autocomplete.Input id={id} placeholder={placeholder} render={<Input />} />
      <ComboboxContent className={POPUP}>
        <ComboboxList>{suggestion}</ComboboxList>
      </ComboboxContent>
    </Autocomplete.Root>
  )
}

/** Several texts as chips. Enter, a comma or picking a suggestion adds one. */
export function ListInput({
  id,
  value,
  onChange,
  suggestions,
  placeholder,
}: {
  id: string
  value: ListValue
  onChange: (value: ListValue) => void
  suggestions: string[]
  placeholder?: string
}) {
  const anchor = useComboboxAnchor()
  return (
    <Combobox<string, true>
      multiple
      items={suggestions}
      value={value.items}
      inputValue={value.draft}
      onInputValueChange={(text, { reason }) => {
        // Closing the popup would clear the text; it is kept, and saved like an added entry.
        if (reason === 'input-change') onChange(typeIntoList(value, text))
      }}
      onValueChange={(items, { reason }) => {
        if (reason === 'escape-key') return
        onChange({ items, draft: reason === 'item-press' ? '' : value.draft })
      }}
    >
      <ComboboxChips ref={anchor} className="w-full">
        <ComboboxValue>
          {(items: string[]) => (
            <Fragment>
              {items.map((item) => (
                <ComboboxChip key={item} className="max-w-full animate-pop">
                  <span className="truncate">{item}</span>
                </ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                className="text-base md:text-sm"
                placeholder={items.length ? '' : placeholder}
                enterKeyHint="enter"
                onKeyDown={(event) => {
                  const picking = event.currentTarget.getAttribute('aria-activedescendant')
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing || picking) return
                  if (!value.draft.trim()) return
                  event.preventDefault() // adds the text instead of saving the form
                  onChange({ items: addToList(value.items, [value.draft]), draft: '' })
                }}
              />
            </Fragment>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor} className={POPUP}>
        <ComboboxList>{suggestion}</ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
