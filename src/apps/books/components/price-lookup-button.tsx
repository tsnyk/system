'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { SearchIcon } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

import { requestNextPrice } from '../request'

/** Looks up the shop's price of every book that has none. Pressing it again stops. */
export function PriceLookupButton({ count }: { count: number }) {
  const router = useRouter()
  const [looked, setLooked] = useState<number | null>(null)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])

  const start = async () => {
    const current = new AbortController()
    controller.current = current
    setLooked(0)
    let filled = 0
    try {
      let after = 0
      for (let done = 1; ; done++) {
        const answer = await requestNextPrice(after, current.signal)
        if (answer.last === null) break
        after = answer.last
        if (answer.filled) filled++
        setLooked(done)
      }
      toast.success(`${filled} ${filled === 1 ? 'price' : 'prices'} found.`)
    } catch (error) {
      if (!current.signal.aborted) toast.error((error as Error).message)
    }
    setLooked(null)
    router.refresh()
  }

  if (looked !== null) {
    return (
      <Button variant="outline" onClick={() => controller.current?.abort()}>
        <Spinner /> {looked} of {count} · Stop
      </Button>
    )
  }
  return (
    <Button variant="outline" onClick={start}>
      <SearchIcon /> Look up book prices
    </Button>
  )
}
