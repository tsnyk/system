import { cn } from '@/lib/utils'

import { formatMoney, toSatang } from '../format'
import type { Money } from '../types'

/** An amount for the end of a row. `signed`: with + or −, money in also in green. */
export function Amount({
  amount,
  currency = 'THB',
  signed = false,
  className,
}: {
  amount: Money
  currency?: string
  signed?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'shrink-0 whitespace-nowrap tabular-nums',
        signed && toSatang(amount) > 0 && 'text-success-foreground dark:text-success',
        className,
      )}
    >
      {formatMoney(amount, currency, { signed })}
    </span>
  )
}
