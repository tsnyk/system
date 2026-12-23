'use client'

import { useSyncExternalStore } from 'react'

import { addToAlbumAction } from '../actions/albums'
import { defaultSend, UploadQueue, type Entry } from './queue'

/** The one queue of this browser tab. */
export const uploads = new UploadQueue(defaultSend, (id, assetIds) =>
  addToAlbumAction({ id, assetIds }),
)

const NONE: readonly Entry[] = []

export const useUploads = () =>
  useSyncExternalStore(uploads.subscribe, uploads.snapshot, () => NONE)
