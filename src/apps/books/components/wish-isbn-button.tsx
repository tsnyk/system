'use client'

import { useState, type ComponentProps } from 'react'

import { HeartIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { WishDialog } from '@/apps/wishlist/components/wish-dialog'

import { BookWishForm } from './book-wish-form'

/** "Add to wishlist" for a book that was just checked. The dialog keeps you on the page. */
export function WishIsbnButton({
  isbn,
  found,
  onAdded,
  variant = 'outline',
  ...props
}: Pick<ComponentProps<typeof Button>, 'size' | 'variant' | 'className'> &
  Pick<ComponentProps<typeof BookWishForm>, 'found'> & {
    isbn: string
    onAdded: () => void
  }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button {...props} variant={variant} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <HeartIcon />
        Add to wishlist
      </Button>
      <WishDialog title="Add to wishlist" open={open} onOpenChange={setOpen}>
        <BookWishForm
          isbn={isbn}
          found={found}
          onDone={() => {
            setOpen(false)
            onAdded()
          }}
        />
      </WishDialog>
    </>
  )
}
