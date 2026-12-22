'use client'

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { PencilIcon, PlusIcon, ShapesIcon, Trash2Icon } from '@/components/icons'
import { CardGrid, EmptyState, PageHeader, PageSection } from '@/components/shell/page'
import { Badge } from '@/components/reui/badge'
import { ListInput } from '@/components/suggest-input'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { addToList, type ListValue } from '@/lib/list-value'

import { deleteCategoryAction, saveCategoryAction } from '../actions'
import { attempt } from '../attempt'
import { transactionsHref } from '../finance-href'
import { plural } from '../format'
import { KIND_CHOICES, KIND_LABEL } from '../labels'
import { CATEGORY_KINDS, type Category, type CategoryKind } from '../types'

import { EditDialog } from './edit-dialog'
import { ChoiceSelect, ConfirmDelete } from './form-parts'

export function CategoryManager({ categories }: { categories: Category[] }) {
  const groups = CATEGORY_KINDS.map((kind) => ({
    kind,
    items: categories.filter((category) => category.kind === kind),
  })).filter(({ items }) => items.length > 0)

  return (
    <>
      <PageHeader
        title="Categories"
        actions={
          <CategoryDialog
            trigger={(open) => (
              <Button onClick={open}>
                <PlusIcon /> Add category
              </Button>
            )}
          />
        }
      />
      {groups.length === 0 ? (
        <EmptyState icon={<ShapesIcon />} title="No categories yet" />
      ) : (
        groups.map(({ kind, items }) => (
          <PageSection key={kind} title={KIND_LABEL[kind]}>
            <CardGrid list>
              {items.map((category) => (
                <CategoryRow key={category.id} category={category} />
              ))}
            </CardGrid>
          </PageSection>
        ))
      )}
    </>
  )
}

function CategoryRow({ category }: { category: Category }) {
  const { id, name, keywords, transactions } = category

  const remove = async () => {
    const result = await attempt(deleteCategoryAction(id))
    if (result.ok) toast.success('Category deleted.')
    else toast.error(result.error)
    return result.ok
  }

  return (
    <li className="flex h-full min-w-0 animate-item items-start gap-1 p-2 rounded-2xl bg-card shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 dark:shadow-none dark:ring-foreground/10">
      <div className="grid min-w-0 flex-1 gap-2 px-2 py-2 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 type-card-title wrap-anywhere">{name}</span>
          {transactions > 0 && (
            <Link
              href={transactionsHref({ category: id })}
              className="shrink-0 rounded-sm text-xs text-muted-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {plural(transactions, 'transaction')}
            </Link>
          )}
        </div>
        {keywords.length > 0 && (
          <ul aria-label="Keywords" className="flex flex-wrap gap-1">
            {keywords.map((keyword) => (
              <li key={keyword} className="max-w-full">
                <Badge
                  variant="secondary"
                  className="h-auto max-w-full wrap-anywhere whitespace-normal"
                >
                  {keyword}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
      <CategoryDialog
        category={category}
        trigger={(open) => (
          <Button variant="ghost" size="icon-lg" aria-label={`Edit ${name}`} onClick={open}>
            <PencilIcon />
          </Button>
        )}
      />
      <ConfirmDelete
        title={`Delete “${name}”?`}
        description={[
          transactions === 0
            ? 'No transaction uses it.'
            : `${plural(transactions, 'transaction')} will have no category.`,
          keywords.length > 0 && `Its ${plural(keywords.length, 'keyword')} will be lost.`,
        ]
          .filter(Boolean)
          .join(' ')}
        trigger={(open) => (
          <Button variant="ghost" size="icon-lg" aria-label={`Delete ${name}`} onClick={open}>
            <Trash2Icon />
          </Button>
        )}
        onConfirm={remove}
      />
    </li>
  )
}

interface CategoryForm {
  name: string
  kind: CategoryKind
  keywords: ListValue
}
const NEW_CATEGORY: CategoryForm = {
  name: '',
  kind: 'expense',
  keywords: { items: [], draft: '' },
}

function CategoryDialog({
  category,
  trigger,
}: {
  category?: Category
  trigger: (open: () => void) => ReactNode
}) {
  const [form, setForm] = useState(NEW_CATEGORY)

  const save = async () => {
    const name = form.name.trim()
    if (!name) return 'Enter a name.'
    const keywords = addToList(form.keywords.items, [form.keywords.draft])
    const result = await attempt(
      saveCategoryAction(category?.id ?? null, { name, kind: form.kind, keywords }),
    )
    if (!result.ok) return result.error
    toast.success(category ? 'Changes saved.' : 'Category added.')
    return null
  }

  return (
    <EditDialog
      title={category ? `Edit “${category.name}”` : 'Add category'}
      trigger={trigger}
      onOpen={() =>
        setForm(
          category
            ? {
                name: category.name,
                kind: category.kind,
                keywords: { items: category.keywords, draft: '' },
              }
            : NEW_CATEGORY,
        )
      }
      onSave={save}
    >
      <Field>
        <FieldLabel htmlFor="category-name">Name</FieldLabel>
        <Input
          id="category-name"
          value={form.name}
          maxLength={60}
          autoComplete="off"
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="category-kind">Kind</FieldLabel>
        <ChoiceSelect
          id="category-kind"
          choices={KIND_CHOICES}
          value={form.kind}
          onChange={(kind) => setForm({ ...form, kind: kind as CategoryKind })}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="category-keywords">
          Keywords
          <span className="font-normal text-muted-foreground">separate with a comma</span>
        </FieldLabel>
        <ListInput
          id="category-keywords"
          value={form.keywords}
          onChange={(keywords) => setForm((current) => ({ ...current, keywords }))}
          suggestions={[]}
          placeholder="7-Eleven, Grab…"
        />
      </Field>
    </EditDialog>
  )
}
