'use client'

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react'

import { cn } from '@/lib/utils'
import {
  backdropText,
  backgroundSrc,
  type BackgroundOptions,
  type SystemBackground,
} from '@/system/background'

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/** Whether a video may play: not with reduced motion, and not when the browser saves data. */
function useMayPlay() {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(REDUCED_MOTION)
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    },
    () => {
      const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } }
      return !window.matchMedia(REDUCED_MOTION).matches && !connection?.saveData
    },
    () => false,
  )
}

/**
 * The background chosen on /-/customization, fixed behind the page in place of its motif and glows
 * (`fallback`). Those come back if the picture cannot be loaded. It sits in the layout, so a video goes on
 * undisturbed while pages change.
 */
export function CustomBackground({
  background,
  fallback,
}: {
  background: SystemBackground | null
  fallback: ReactNode
}) {
  const [broken, setBroken] = useState<string | null>(null)
  if (!background || broken === background.image) return fallback
  const text = backdropText(background.dim)
  return (
    <>
      {/* In the HTML, so that the first paint has it. Captions and descriptions stand directly on
          the picture; doubled selectors win over the theme in globals.css whatever the order. */}
      <style>
        {`body::before{display:none}` +
          `:root:root,:root [data-accent]{--muted-foreground:oklch(${text.light} calc(0.012*var(--k)) var(--h))}` +
          `:root.dark,:root.dark [data-accent]{--muted-foreground:oklch(${text.dark} calc(0.01*var(--k)) var(--h))}`}
      </style>
      <div
        aria-hidden="true"
        data-custom-background=""
        className="pointer-events-none fixed inset-0 -z-1 overflow-hidden bg-background"
      >
        <BackgroundLayers
          key={background.image}
          image={backgroundSrc(background.image)}
          small={backgroundSrc(background.small)}
          video={background.video && backgroundSrc(background.video)}
          options={background}
          onBroken={() => setBroken(background.image)}
        />
      </div>
    </>
  )
}

/** Picture, video on top of it once it plays, and the dim layer. Fills its positioned parent. */
export function BackgroundLayers({
  image,
  small,
  video,
  options,
  onBroken,
}: {
  image: string
  small?: string
  video: string | null
  options: BackgroundOptions
  onBroken?: () => void
}) {
  const mayPlay = useMayPlay()
  const picture = useRef<HTMLImageElement>(null)
  const broken = useRef(onBroken)
  useEffect(() => {
    broken.current = onBroken
  })
  // It may have failed before React was there to listen.
  useEffect(() => {
    if (picture.current?.complete && picture.current.naturalWidth === 0) broken.current?.()
  }, [])

  const cover = 'absolute inset-0 size-full object-cover'
  const objectPosition = `${options.x}% ${options.y}%`
  return (
    <>
      <div
        className="absolute"
        // Beyond the edges, where a blur would otherwise let the page shine through.
        style={{
          inset: -2 * options.blur,
          filter: options.blur > 0 ? `blur(${options.blur}px)` : undefined,
        }}
      >
        <picture>
          {small && <source media="(max-width: 767px)" srcSet={small} />}
          <img
            ref={picture}
            src={image}
            alt=""
            decoding="async"
            draggable={false}
            className={cover}
            style={{ objectPosition }}
            onError={() => broken.current?.()}
          />
        </picture>
        {video && mayPlay && (
          <BackgroundVideo key={video} src={video} className={cover} position={objectPosition} />
        )}
      </div>
      <div
        data-dim=""
        className="absolute inset-0 bg-background"
        style={{ opacity: options.dim / 100 }}
      />
    </>
  )
}

function BackgroundVideo({
  src,
  className,
  position,
}: {
  src: string
  className: string
  position: string
}) {
  const ref = useRef<HTMLVideoElement>(null)
  // Invisible until it plays: a phone that refuses to start it would draw a play button.
  const [playing, setPlaying] = useState(false)
  usePlayWhileVisible(ref)
  return (
    <video
      ref={ref}
      src={src}
      muted
      loop
      autoPlay
      playsInline
      disablePictureInPicture
      disableRemotePlayback
      preload="auto"
      tabIndex={-1}
      className={cn(className, 'transition-opacity duration-500', !playing && 'opacity-0')}
      style={{ objectPosition: position }}
      onPlaying={() => setPlaying(true)}
      onError={() => setPlaying(false)}
    />
  )
}

/** Starts the video, and pauses it while the tab is hidden. */
function usePlayWhileVisible(ref: RefObject<HTMLVideoElement | null>) {
  useEffect(() => {
    const video = ref.current
    if (!video) return
    // React leaves the attribute out of the HTML, and browsers only start a silent video by themselves.
    video.muted = true
    const follow = () => {
      if (document.hidden) video.pause()
      // Refused, for example in low power mode: the picture stays.
      else video.play()?.catch(() => undefined)
    }
    follow()
    document.addEventListener('visibilitychange', follow)
    return () => document.removeEventListener('visibilitychange', follow)
  }, [ref])
}
