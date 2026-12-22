'use client'

import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type RowData,
  type RowSelectionState,
  type SortingState,
  type Updater,
} from '@tanstack/react-table'
import { XIcon } from '@/components/icons'
import { useMemo, useState, type ReactNode } from 'react'

import { DataGrid, dataGridFeatures, type DataGridFeatures } from '@/components/reui/data-grid/data-grid'
import { DataGridPagination } from '@/components/reui/data-grid/data-grid-pagination'
import { DataGridScrollArea } from '@/components/reui/data-grid/data-grid-scroll-area'
import { DataGridTable, DataGridTableRowSelect, DataGridTableRowSelectAll } from '@/components/reui/data-grid/data-grid-table'
import { Button } from '@/components/ui/button'
import { useListParams } from '@/hooks/use-list-params'
import { cn } from '@/lib/utils'

export type GridColumn<T extends RowData> = ColumnDef<DataGridFeatures, T>

function parseSort(sort: string): SortingState {
  if (!sort) return []
  return [{ id: sort.replace(/^-/, ''), desc: sort.startsWith('-') }]
}

function resolve<T>(updater: Updater<T>, current: T): T {
  return typeof updater === 'function' ? (updater as (old: T) => T)(current) : updater
}

/**
 * Server-driven ReUI data grid: rows are one page rendered by a server component;
 * paging, sorting and page size write to the URL, which re-renders the page.
 */
export function ListGrid<T extends RowData & { id: number }>({
  columns,
  rows,
  total,
  page,
  limit,
  sort,
  toolbar,
  bulkActions,
  emptyMessage,
  onRowClick,
  selectable = true,
  pending = false,
}: {
  columns: GridColumn<T>[]
  rows: T[]
  total: number
  page: number
  limit: number
  sort: string
  toolbar?: ReactNode
  bulkActions?: (ids: number[], clear: () => void) => ReactNode
  emptyMessage?: ReactNode
  onRowClick?: (row: T) => void
  selectable?: boolean
  /** Dims the rows while a filter outside the grid is loading. */
  pending?: boolean
}) {
  const { setParams, isPending } = useListParams()
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})

  // A new page of rows (navigation, filters, revalidation) starts with a clean selection.
  const [selectionRows, setSelectionRows] = useState(rows)
  if (selectionRows !== rows) {
    setSelectionRows(rows)
    setRowSelection({})
  }

  const pagination: PaginationState = { pageIndex: page - 1, pageSize: limit }
  const sorting = parseSort(sort)

  const allColumns = useMemo<GridColumn<T>[]>(
    () =>
      selectable
        ? [
            {
              id: 'select',
              header: () => <DataGridTableRowSelectAll />,
              cell: ({ row }) => <DataGridTableRowSelect row={row} />,
              enableSorting: false,
              enableHiding: false,
              size: 44,
            },
            ...columns,
          ]
        : columns,
    [columns, selectable],
  )

  const table = useTable({
    features: dataGridFeatures,
    columns: allColumns,
    data: rows,
    manualPagination: true,
    manualSorting: true,
    rowCount: total,
    getRowId: (row: T) => String(row.id),
    enableRowSelection: selectable,
    state: { pagination, sorting, rowSelection },
    onPaginationChange: (updater) => {
      const next = resolve(updater, pagination)
      setParams({ page: next.pageIndex + 1, limit: next.pageSize === 25 ? null : next.pageSize, sort: sort || null })
    },
    onSortingChange: (updater) => {
      const next = resolve(updater, sorting)[0]
      setParams({ sort: next ? `${next.desc ? '-' : ''}${next.id}` : null })
    },
    onRowSelectionChange: setRowSelection,
  })

  const selectedIds = Object.keys(rowSelection)
    .filter((key) => rowSelection[key])
    .map(Number)
  const clear = () => setRowSelection({})

  return (
    <DataGrid
      table={table}
      recordCount={total}
      isLoading={isPending}
      emptyMessage={emptyMessage}
      onRowClick={onRowClick}
      // Rows animate when they enter; the skeleton that replaces them while sorting does not.
      // They come from the side: moving down would make the scroll area show a scrollbar.
      tableClassNames={{
        body: isPending
          ? ''
          : '*:animate-in *:duration-150 *:fade-in-0 *:fill-mode-backwards',
      }}
      tableLayout={{ headerSticky: true, rowBorder: true, headerBackground: true, width: 'auto' }}
    >
      <div className="grid min-w-0 gap-4">
        <div className="flex min-h-10 min-w-0 flex-wrap items-center gap-2 *:animate-pop">
          {selectedIds.length > 0 && bulkActions ? (
            <div
              key="bulk"
              className="glass-strong flex w-full flex-wrap items-center gap-2 rounded-3xl py-1.5 pr-1.5 pl-4 sm:rounded-full"
            >
              <span className="text-sm font-medium">
                <span key={selectedIds.length} className="inline-block animate-pop tabular-nums">
                  {selectedIds.length}
                </span>{' '}
                selected
              </span>
              <Button variant="ghost" size="sm" onClick={clear}>
                <XIcon /> Clear
              </Button>
              <div className="ml-auto flex items-center gap-2">{bulkActions(selectedIds, clear)}</div>
            </div>
          ) : (
            toolbar
          )}
        </div>
        <div className="min-w-0 overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_oklch(0_0_0/4%),0_4px_16px_-8px_oklch(0_0_0/8%)] ring-1 ring-foreground/8 dark:shadow-none dark:ring-foreground/10">
          <div className={cn('transition-opacity duration-200', pending && 'opacity-60')}>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </div>
          <div className="border-t px-3 py-2">
            <DataGridPagination sizes={[10, 25, 50, 100]} />
          </div>
        </div>
      </div>
    </DataGrid>
  )
}
