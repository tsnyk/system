'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'

import { BookWishForm } from '@/apps/books/components/book-wish-form'
import { ItemWishForm } from '@/apps/items/components/item-wish-form'
import { PlusIcon } from '@/components/icons'
import { accentScope } from '@/components/shell/app-mark'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { KIND } from '../kinds'
import { WISH_KINDS, type WishKind } from '../types'
import { WishDialog } from './wish-dialog'

interface Props {
  kinds: readonly WishKind[]
  isbn?: string
}

/** Opens the dialog to add a wish. With several `kinds` it first asks which one. */
export function AddWishButton(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon /> Add to wishlist
      </Button>
      <AddWishDialog {...props} open={open} onOpenChange={setOpen} />
    </>
  )
}

/** The same dialog, opened by `?add` in the URL: "Add to wishlist" in "Jump to" leads there. */
export function AddWishFromLink(props: Props) {
  const open = useSearchParams().has('add')
  const close = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('add')
    // Only the address changes: the page itself does not use `add`.
    window.history.replaceState(null, '', url.pathname + url.search)
  }
  return <AddWishDialog {...props} open={open} onOpenChange={(next) => !next && close()} />
}

function AddWishDialog({
  kinds,
  isbn,
  open,
  onOpenChange,
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const [kind, setKind] = useState<WishKind>(kinds[0])

  const done = () => {
    onOpenChange(false)
    toast.success('Added to your wishlist.')
    router.refresh()
  }
  const form = (of: WishKind) =>
    of === 'book' ? <BookWishForm isbn={isbn} onDone={done} /> : <ItemWishForm onDone={done} />

  return (
    <WishDialog title="Add to wishlist" open={open} onOpenChange={onOpenChange}>
      {kinds.length === 1 ? (
        form(kinds[0])
      ) : (
        <Tabs
          value={kind}
          onValueChange={(value) => setKind(value as WishKind)}
          className="min-w-0 gap-5"
        >
          <TabsList aria-label="What do you want?" className="h-14! w-full sm:h-11!">
            {WISH_KINDS.filter((of) => kinds.includes(of)).map((of) => {
              const { label, app } = KIND[of]
              return (
                <TabsTrigger key={of} value={of}>
                  <span {...accentScope(app.accentHue)} className="contents">
                    <app.icon className="text-primary" />
                  </span>
                  {label}
                </TabsTrigger>
              )
            })}
          </TabsList>
          {kinds.map((of) => (
            <TabsContent key={of} value={of} className="min-w-0">
              {form(of)}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </WishDialog>
  )
}
