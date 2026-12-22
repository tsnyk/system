import Link from 'next/link'

import { ChevronRightIcon } from '@/components/icons'
import { cn } from '@/lib/utils'

import { overviewHref } from '../finance-href'
import { formatMoney, formatMonth, formatMonthShort, toSatang } from '../format'
import type { Month, MonthSummary } from '../types'

import { Amount } from './money'

/** The next round number of baht for the top of the axis. */
export function axisTop(satang: number[]): number {
  const highest = Math.max(100, ...satang.map((value) => value / 100))
  const power = 10 ** Math.floor(Math.log10(highest))
  return ([1, 2, 4, 6, 8, 10].find((step) => step * power >= highest) ?? 10) * power
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

const SERIES = [
  // Calm neutral for income, the accent for spending (what the page is about).
  { key: 'income', label: 'Income', bar: 'bg-foreground/30' },
  { key: 'spending', label: 'Spending', bar: 'bg-primary' },
] as const

/** Two columns per month, on one scale. A month leads to its overview. */
export function MonthChart({ months, selected }: { months: MonthSummary[]; selected: Month }) {
  const top = axisTop(months.flatMap(({ income, spending }) => [income, spending].map(toSatang)))
  const height = (value: number) => `${Math.max(0, Math.min(100, (value / 100 / top) * 100))}%`

  return (
    <div className="grid gap-4">
      <ul aria-label="Legend" className="flex gap-4 text-xs text-muted-foreground">
        {SERIES.map(({ key, label, bar }) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden className={cn('size-2.5 rounded-[3px]', bar)} />
            {label}
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-xs text-muted-foreground tabular-nums">
        <div aria-hidden className="relative h-44 w-10 text-right">
          <span className="absolute top-0 right-0 -translate-y-1/2">{compact.format(top)}</span>
          <span className="absolute top-1/2 right-0 -translate-y-1/2">
            {compact.format(top / 2)}
          </span>
          <span className="absolute right-0 bottom-0 translate-y-1/2">0</span>
        </div>
        <div className="relative h-44">
          {['top-0', 'top-1/2', 'top-full'].map((position) => (
            <span
              key={position}
              aria-hidden
              className={cn('absolute inset-x-0 border-t', position)}
            />
          ))}
          <ol className="absolute inset-x-0 top-0 -bottom-6 flex">
            {months.map(({ month, income, spending }, index) => {
              const values = { income, spending }
              // Shifted by its own share, so the tooltip never leaves the chart.
              const share = months.length > 1 ? (index / (months.length - 1)) * 100 : 50
              return (
                <li key={month} className="relative min-w-0 flex-1">
                  <Link
                    href={overviewHref(month)}
                    scroll={false}
                    aria-current={month === selected ? 'date' : undefined}
                    aria-label={`${formatMonth(month)}: income ${formatMoney(income)}, spending ${formatMoney(spending)}`}
                    className={cn(
                      'group/month flex h-full flex-col rounded-lg transition-colors duration-150 outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50',
                      month === selected && 'bg-brand-soft hover:bg-brand-soft',
                    )}
                  >
                    <span aria-hidden className="flex h-44 items-end justify-center gap-0.5 px-0.5">
                      {SERIES.map(({ key, bar }) => (
                        <span
                          key={key}
                          className={cn('w-full max-w-4 rounded-t-sm', bar)}
                          style={{ height: height(toSatang(values[key])) }}
                        />
                      ))}
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-6 items-end justify-center text-[11px] sm:text-xs',
                        month === selected && 'font-semibold text-brand-soft-foreground',
                      )}
                    >
                      <span className="sm:hidden">{formatMonthShort(month).slice(0, 1)}</span>
                      <span className="hidden sm:inline">{formatMonthShort(month)}</span>
                    </span>
                    <span
                      aria-hidden
                      className="pointer-events-none absolute top-0 left-1/2 z-10 hidden gap-1 rounded-xl bg-popover px-3 py-2 text-popover-foreground shadow-md ring-1 ring-foreground/10 group-hover/month:grid group-focus-visible/month:grid"
                      style={{ transform: `translateX(-${share}%)` }}
                    >
                      <span className="whitespace-nowrap text-muted-foreground">
                        {formatMonth(month)}
                      </span>
                      {SERIES.map(({ key, label, bar }) => (
                        <span key={key} className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className={cn('h-0.5 w-3 rounded-full', bar)} />
                          <strong className="font-semibold">{formatMoney(values[key])}</strong>
                          <span className="text-muted-foreground">{label}</span>
                        </span>
                      ))}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ol>
        </div>
      </div>

      <details className="group/details pt-6">
        <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1 rounded-lg text-sm text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <ChevronRightIcon className="size-4 transition-transform group-open/details:rotate-90" />
          Show as a table
        </summary>
        <table className="mt-1 w-full text-xs tabular-nums sm:text-sm [&_tbody_tr]:border-t [&_td]:py-1.5 [&_td]:pl-2 [&_td]:text-right [&_th]:py-1.5 [&_th]:font-medium">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="text-left">
                Month
              </th>
              <th scope="col" className="pl-2 text-right">
                Income
              </th>
              <th scope="col" className="pl-2 text-right">
                Spending
              </th>
            </tr>
          </thead>
          <tbody>
            {[...months].reverse().map(({ month, income, spending }) => (
              <tr key={month}>
                <th scope="row" className="text-left">
                  {formatMonthShort(month)} {month.slice(0, 4)}
                </th>
                <td>
                  <Amount amount={income} />
                </td>
                <td>
                  <Amount amount={spending} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
