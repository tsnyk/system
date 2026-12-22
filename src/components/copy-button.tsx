'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { CheckIcon, CopyIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setCopied(true)
        } catch {
          toast.error('The browser did not allow copying. Select the text instead.')
        }
      }}
    >
      {copied ? <CheckIcon className="animate-pop" /> : <CopyIcon />}
    </Button>
  )
}
