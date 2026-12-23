'use client'

import type { OcrText } from '../../types'

/** The text Immich read in a photo, where it is, so it can be selected and copied. */
export function TextLayer({ texts }: { texts: OcrText[] }) {
  return (
    <div className="absolute inset-0" onPointerDown={(event) => event.stopPropagation()}>
      {texts.map((item) => {
        const xs = [item.x1, item.x2, item.x3, item.x4]
        const ys = [item.y1, item.y2, item.y3, item.y4]
        const left = Math.min(...xs)
        const top = Math.min(...ys)
        return (
          <span
            key={item.id}
            title={item.text}
            className="absolute cursor-text overflow-hidden rounded-sm bg-black/55 text-[10px] leading-tight text-white outline outline-white/50 select-text"
            style={{
              left: `${left * 100}%`,
              top: `${top * 100}%`,
              width: `${(Math.max(...xs) - left) * 100}%`,
              minHeight: `${(Math.max(...ys) - top) * 100}%`,
            }}
          >
            {item.text}
          </span>
        )
      })}
    </div>
  )
}
