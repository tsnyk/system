import {
  ArrowLeftRightIcon,
  CloudUploadIcon,
  CreditCardIcon,
  GaugeIcon,
  ShapesIcon,
  ShoppingBagIcon,
} from '@/components/icons'
import type { AppNav } from '@/components/shell/nav'

export const FINANCE_NAV: AppNav = {
  create: [{ title: 'Import statement', href: '/-/finance/import', icon: CloudUploadIcon }],
  groups: [
    {
      label: 'Finance',
      items: [
        { title: 'Overview', href: '/-/finance', icon: GaugeIcon, exact: true },
        { title: 'Transactions', href: '/-/finance/transactions', icon: ArrowLeftRightIcon },
        { title: 'Purchases', href: '/-/finance/purchases', icon: ShoppingBagIcon },
      ],
    },
    {
      label: 'Organize',
      items: [
        { title: 'Accounts', href: '/-/finance/accounts', icon: CreditCardIcon },
        { title: 'Categories', href: '/-/finance/categories', icon: ShapesIcon },
      ],
    },
  ],
  // The only page of a single thing is the one that chooses the payment of a purchase.
  itemLabel: 'Payment',
}
