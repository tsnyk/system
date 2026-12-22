'use client'

import { asChoices, FilterToolbar } from '@/components/filter-toolbar'

import { devicesHref } from '../devices-href'
import { KIND_CHOICES, SORT_CHOICES, STATUS_CHOICES } from '../labels'
import type { DeviceFacets, DeviceQuery } from '../types'

/** Search, filters and sort; on phones the filters are in a bottom sheet. */
export function DevicesToolbar({
  query,
  facets,
}: {
  query: Omit<DeviceQuery, 'page' | 'limit'>
  facets: Pick<DeviceFacets, 'manufacturers' | 'locations' | 'owners' | 'tags'>
}) {
  return (
    <FilterToolbar
      query={{ ...query }}
      href={(next) => devicesHref(next as Partial<DeviceQuery>)}
      filters={[
        { key: 'kind', label: 'Kind', any: 'All kinds', choices: KIND_CHOICES },
        { key: 'status', label: 'Status', any: 'Any status', choices: STATUS_CHOICES },
        {
          key: 'manufacturer',
          label: 'Manufacturer',
          any: 'All manufacturers',
          choices: asChoices(facets.manufacturers),
        },
        {
          key: 'location',
          label: 'Location',
          any: 'All locations',
          choices: asChoices(facets.locations),
        },
        { key: 'owner', label: 'Owner', any: 'Everyone', choices: asChoices(facets.owners) },
        { key: 'tag', label: 'Tag', any: 'All tags', choices: asChoices(facets.tags) },
      ]}
      sorts={SORT_CHOICES}
      searchLabel="Search your devices"
      placeholder="Name, model, serial, hostname, IP…"
      showLabel="Show devices"
    />
  )
}
