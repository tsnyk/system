'use client'

/** How the parts of an Immich page tell each other that photos have changed. */

/** Timelines on the page load again when this is sent. */
export const RELOAD_EVENT = 'immich:reload'
/** The details of these photos (all without a list) are not up to date any more. */
export const DETAILS_EVENT = 'immich:details'

/** The timeline reads its months again, without losing its place. */
export const reloadPhotos = () => window.dispatchEvent(new Event(RELOAD_EVENT))

export const detailsChanged = (ids?: string[]) =>
  window.dispatchEvent(new CustomEvent<string[] | undefined>(DETAILS_EVENT, { detail: ids }))
