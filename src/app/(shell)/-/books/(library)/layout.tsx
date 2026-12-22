import { Suspense, type ReactNode } from 'react'

import { LibraryCrumbs } from '@/apps/books/components/library-crumbs'

export default function LibraryLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense>
        <LibraryCrumbs />
      </Suspense>
      {children}
    </>
  )
}
