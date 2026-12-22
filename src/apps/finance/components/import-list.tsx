'use client'

import { toast } from 'sonner'

import { Undo2Icon } from '@/components/icons'
import { LocalTime } from '@/components/local-time'
import { Button } from '@/components/ui/button'

import { deleteImportAction } from '../actions'
import { attempt } from '../attempt'
import { formatPeriod, plural } from '../format'
import type { ImportSummary } from '../types'

import { ConfirmDelete } from './form-parts'

export function ImportList({ imports }: { imports: ImportSummary[] }) {
  if (imports.length === 0) return null

  const undo = async (id: number) => {
    const result = await attempt(deleteImportAction(id))
    if (result.ok) toast.success('Import undone.')
    else toast.error(result.error)
    return result.ok
  }

  return (
    <section aria-labelledby="imports" className="grid gap-4">
      <h2 id="imports" className="type-section">
        Earlier imports
      </h2>
      <ul className="divide-y overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/8 dark:ring-foreground/10">
        {imports.map(({ id, fileName, accountName, from, to, added, createdAt }) => (
          <li key={id} className="flex animate-item items-center gap-3 p-4 text-sm sm:px-5">
            <div className="grid min-w-0 flex-1 gap-0.5">
              <span className="font-medium wrap-anywhere">{fileName}</span>
              <span className="text-xs wrap-anywhere text-muted-foreground">
                {[accountName, formatPeriod(from, to), `${added.toLocaleString('en')} added`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <LocalTime value={createdAt} className="text-xs text-muted-foreground" />
            </div>
            <ConfirmDelete
              title={`Undo the import of “${fileName}”?`}
              description={
                added === 0
                  ? 'It added no transactions.'
                  : `The ${plural(added, 'transaction')} it added will be deleted, with their notes and categories.`
              }
              action="Undo import"
              trigger={(open) => (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Undo import of ${fileName}`}
                  onClick={open}
                >
                  <Undo2Icon /> Undo
                </Button>
              )}
              onConfirm={() => undo(id)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
