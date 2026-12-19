'use client'

import { UserProfile } from '@clerk/nextjs'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

const AccountDialogContext = createContext<{ open: () => void } | null>(null)

/** Opens the account popup from anywhere in the admin (user menu, ⌘K). */
export function useAccountDialog() {
  const value = useContext(AccountDialogContext)
  if (!value) throw new Error('useAccountDialog must be used inside <AccountDialogProvider>')
  return value
}

/**
 * Clerk's profile (email, passkeys, two-factor, connected OAuth accounts) as a popup
 * over a blurred backdrop, instead of a separate page. Clerk's own navigation inside
 * it uses the URL hash, so the page underneath stays put.
 */
export function AccountDialogProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  const value = useMemo(() => ({ open: () => setOpen(true) }), [])

  return (
    <AccountDialogContext.Provider value={value}>
      {children}
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setOpen(open)
          // Drop Clerk's #/security etc. so reopening starts on the profile tab.
          if (!open && window.location.hash)
            history.replaceState(null, '', window.location.pathname + window.location.search)
        }}
      >
        <DialogContent
          overlayClassName="bg-black/30 supports-backdrop-filter:backdrop-blur-md"
          className="w-auto max-w-[calc(100%-2rem)] overflow-hidden p-0 sm:max-w-fit"
        >
          <DialogTitle className="sr-only">Account</DialogTitle>
          <DialogDescription className="sr-only">
            Your profile, sign-in methods and connected accounts.
          </DialogDescription>
          <div className="max-h-[85dvh] overflow-y-auto">
            <UserProfile
              routing="hash"
              appearance={{
                elements: {
                  rootBox: 'w-full',
                  cardBox: 'shadow-none rounded-none border-0',
                },
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </AccountDialogContext.Provider>
  )
}
