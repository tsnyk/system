'use client'

import { useState, type ReactElement } from 'react'

import { Input } from '@/components/ui/input'

import { createSectionAction, renameSectionAction } from '../actions'
import type { Section } from '../types'
import { FormDialog } from './form-dialog'
import { Row } from './row'

/** Adds a category, or gives one another name. */
export function CategoryDialog({ section, trigger }: { section?: Section; trigger: ReactElement }) {
  const [name, setName] = useState('')
  return (
    <FormDialog
      title={section ? 'Rename category' : 'Add category'}
      description="A heading for monitors, here and on the status page. Visitors see it once it has a public monitor."
      trigger={trigger}
      submit={section ? 'Save' : 'Add'}
      done={section ? 'Category renamed.' : 'Category added.'}
      missing={!name.trim()}
      onOpen={() => setName(section?.name ?? '')}
      onSave={() => (section ? renameSectionAction(section.id, name) : createSectionAction(name))}
    >
      <Row label="Name" htmlFor="category-name">
        <Input
          id="category-name"
          value={name}
          maxLength={100}
          autoComplete="off"
          placeholder="Websites, Games…"
          onChange={(event) => setName(event.target.value)}
        />
      </Row>
    </FormDialog>
  )
}
