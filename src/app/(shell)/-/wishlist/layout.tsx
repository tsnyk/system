import type { Metadata } from 'next'
import type React from 'react'

import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Wishlist', template: '%s · Wishlist' } }

export default async function WishlistLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return children
}
