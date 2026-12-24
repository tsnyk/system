import { useEffect, useState } from 'react'

/**
 * While `active`, holds back links that lead away from the page, and lets the browser ask before the
 * tab is closed. Returns the link waiting for an answer.
 */
export function useLeaveGuard(active: boolean) {
  const [href, setHref] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return
      const link =
        event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return
      const url = new URL(link.href, location.href)
      if (url.origin !== location.origin) return // the browser asks
      event.preventDefault()
      event.stopPropagation()
      setHref(url.pathname + url.search + url.hash)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    // Capturing, to come before the links' own handlers.
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [active])

  return { href, stay: () => setHref(null) }
}
