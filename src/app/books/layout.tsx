import type { Metadata } from 'next'
import type React from 'react'

import { BooksHeader } from '@/apps/books/components/books-header'
import { requireSession } from '@/auth/session'

export const metadata: Metadata = { title: { default: 'Books', template: '%s · Books' } }

export default async function BooksLayout({ children }: { children: React.ReactNode }) {
  await requireSession()
  return (
    <div className="flex min-h-dvh flex-col">
      <BooksHeader />
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  )
}
