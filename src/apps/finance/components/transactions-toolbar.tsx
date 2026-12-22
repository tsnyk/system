'use client'

import { FilterToolbar, type Choice } from '@/components/filter-toolbar'

import { transactionsHref } from '../finance-href'
import { accountChoices, categoryChoices, monthChoices } from '../labels'
import type { Account, Category, Month, TransactionQuery } from '../types'

const DIRECTIONS: Choice[] = [
  { value: 'in', label: 'Money in' },
  { value: 'out', label: 'Money out' },
]

export function TransactionsToolbar({
  query,
  accounts,
  categories,
  month,
}: {
  query: Omit<TransactionQuery, 'page' | 'limit'>
  accounts: Pick<Account, 'id' | 'name'>[]
  categories: Pick<Category, 'id' | 'name'>[]
  /** the current one, the newest that can be chosen */
  month: Month
}) {
  const text = (value: string | number | undefined) => value && String(value)
  return (
    <FilterToolbar
      query={{
        q: query.q,
        sort: '',
        account: text(query.account) || undefined,
        category: text(query.category) || undefined,
        direction: query.direction,
        month: query.month,
      }}
      href={transactionsHref}
      filters={[
        { key: 'month', label: 'Month', any: 'All months', choices: monthChoices(month) },
        {
          key: 'account',
          label: 'Account',
          any: 'All accounts',
          choices: accountChoices(accounts),
        },
        {
          key: 'category',
          label: 'Category',
          any: 'All categories',
          choices: [{ value: 'none', label: 'No category' }, ...categoryChoices(categories)],
        },
        { key: 'direction', label: 'Direction', any: 'In and out', choices: DIRECTIONS },
      ]}
      sorts={[]}
      searchLabel="Search transactions"
      placeholder="Description, note or amount"
      showLabel="Show transactions"
    />
  )
}
