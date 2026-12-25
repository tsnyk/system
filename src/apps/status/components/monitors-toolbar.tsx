'use client'

import { FilterToolbar } from '@/components/filter-toolbar'

import { choicesOf, kindLabel, STATUS } from '../labels'
import type { MonitorType } from '../monitor-types'
import { monitorsHref, type MonitorQuery } from '../query'

export function MonitorsToolbar({ query, kinds }: { query: MonitorQuery; kinds: MonitorType[] }) {
  return (
    <FilterToolbar
      query={{ ...query, sort: '' }}
      href={({ q, status, kind }) => monitorsHref({ q, status, kind } as MonitorQuery)}
      filters={[
        { key: 'status', label: 'State', any: 'Any state', choices: choicesOf(STATUS) },
        {
          key: 'kind',
          label: 'Kind',
          any: 'All kinds',
          choices: kinds.map((type) => ({ value: type, label: kindLabel(type) })),
        },
      ]}
      sorts={[]}
      searchLabel="Search monitors"
      placeholder="Search by name, category or address"
      showLabel="Show monitors"
    />
  )
}
