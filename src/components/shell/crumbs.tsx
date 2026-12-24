'use client'

import { useLayoutEffect, useSyncExternalStore } from 'react'

/**
 * Breadcrumbs come from the URL (`breadcrumbsFor`), which only knows generic labels such as
 * "Book". A page that knows better tells the header here, while it is on screen:
 *
 *   <CrumbLabel href="/-/books/12" label="Dune" />        Books › Dune › Edit
 *   <CrumbTrail crumbs={[{ label: 'Tags', href: … }, { label: 'Sci-fi', href: … }]} />
 *                                                          Books › Tags › Sci-fi
 *
 * CrumbLabel renames the crumb of one address, also after the page has gone: the next page below it
 * may still be loading, and the name is right wherever that address appears. CrumbTrail adds crumbs
 * after the URL's own ones. Both act before the browser paints, so no crumb shows up in between.
 */
export interface Crumb {
  label: string
  href: string
}

interface State {
  labels: Record<string, string>
  trail: Crumb[]
}

let state: State = { labels: {}, trail: [] }
const listeners = new Set<() => void>()

function update(next: (current: State) => State) {
  state = next(state)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const EMPTY: State = { labels: {}, trail: [] }

/** What pages have said about the current breadcrumbs. */
export function useCrumbOverrides(): State {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  )
}

/** Applies the overrides to the crumbs built from the URL. */
export function applyCrumbOverrides(crumbs: Crumb[], { labels, trail }: State): Crumb[] {
  const renamed = crumbs.map((crumb) =>
    labels[crumb.href] ? { ...crumb, label: labels[crumb.href] } : crumb,
  )
  const known = new Set(renamed.map((crumb) => crumb.href))
  return [...renamed, ...trail.filter((crumb) => !known.has(crumb.href))]
}

export function CrumbLabel({ href, label }: { href: string; label: string }) {
  useLayoutEffect(() => {
    update((current) => ({ ...current, labels: { ...current.labels, [href]: label } }))
  }, [href, label])
  return null
}

export function CrumbTrail({ crumbs }: { crumbs: Crumb[] }) {
  const key = JSON.stringify(crumbs)
  useLayoutEffect(() => {
    const trail = JSON.parse(key) as Crumb[]
    update((current) => ({ ...current, trail }))
    return () =>
      update((current) => (current.trail === trail ? { ...current, trail: [] } : current))
  }, [key])
  return null
}
