'use client'

import { useState } from 'react'

import { cn } from '@/lib/utils'

import type { ItemImage } from '../types'

import { photoSrc } from '../items-href'

import { ItemPhoto } from './item-photo'

/** One large photo, and thumbnails to choose it when there are several. */
export function PhotoGallery({ images, name }: { images: ItemImage[]; name: string }) {
  const [chosen, setChosen] = useState(0)
  const index = Math.min(chosen, images.length - 1)
  const image = images[index]
  if (!image) return <ItemPhoto className="animate-item rounded-2xl" />

  return (
    <div className="grid animate-item content-start gap-2">
      <a
        href={photoSrc(image.file)}
        target="_blank"
        rel="noopener"
        aria-label={`Open photo ${index + 1} in full size`}
        className="cursor-zoom-in rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ItemPhoto
          src={photoSrc(image.file)}
          alt={name}
          fit="contain"
          className="rounded-2xl bg-card"
        />
      </a>
      {images.length > 1 && (
        <ul aria-label="Photos" className="grid grid-cols-5 gap-2">
          {images.map(({ file }, i) => (
            <li key={file}>
              <button
                type="button"
                aria-label={`Photo ${i + 1} of ${images.length}`}
                aria-pressed={i === index}
                onClick={() => setChosen(i)}
                className={cn(
                  'press block w-full cursor-pointer rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  i === index ? 'ring-2 ring-primary' : 'opacity-70 hover:opacity-100',
                )}
              >
                <ItemPhoto src={photoSrc(file)} className="rounded-xl" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
