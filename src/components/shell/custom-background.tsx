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
  backgroundFor,
  backgroundSrc,
  PHONE_MEDIA,
  type BackgroundOptions,
  type SystemBackground,
  type SystemBackgrounds,
} from '@/system/background/settings'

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

/** Whether this is a phone. False on the server and in the first render, where only CSS knows. */
function useIsPhone() {
  return useSyncExternalStore(
    (changed) => {
      const query = window.matchMedia(PHONE_MEDIA)
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    },
    () => window.matchMedia(PHONE_MEDIA).matches,
    () => false,
  )
}

/** Stands in on a device without a picture of its own, so that it does not load the other one's. */
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

/**
 * The background chosen on /-/customization, fixed behind the page in place of its motif and glows
 * (`fallback`). Those come back if the picture cannot be loaded. It sits in the layout, so a video goes on
 * undisturbed while pages change.
 *
 * The server does not know what device asks. So the HTML has what both show, and media queries
 * decide: the first paint is right, and only the picture of this device is loaded.
 */
export function CustomBackground({
  backgrounds,
  fallback,
}: {
  backgrounds: SystemBackgrounds
  fallback: ReactNode
}) {
  const [broken, setBroken] = useState<string | null>(null)
  const isPhone = useIsPhone()
  const { computer } = backgrounds
  const phone = backgroundFor(backgrounds, 'phone')
  const current = isPhone ? phone : computer
  if ((!computer && !phone) || (current && broken === current.image)) return fallback
  const same = backgrounds.phone === 'same'
  return (
    <>
      {/* In the HTML, so that the first paint has it. */}
      <style>
        {same
          ? pageCss(computer)
          : `@media not (${PHONE_MEDIA}){${pageCss(computer)}}@media ${PHONE_MEDIA}{${pageCss(phone)}}`}
      </style>
      {(!computer || !phone) && <div data-drawn-background="">{fallback}</div>}
      <div
        aria-hidden="true"
        data-custom-background=""
        className="pointer-events-none fixed inset-0 -z-1 overflow-hidden bg-background"
      >
        <BackgroundLayers
          key={`${computer?.image} ${phone?.image}`}
          image={computer ? backgroundSrc(computer.image) : EMPTY}
          small={computer ? backgroundSrc(computer.small) : undefined}
          phone={same ? undefined : phone ? backgroundSrc(phone.small) : EMPTY}
          video={current?.video ? backgroundSrc(current.video) : null}
          look={same && computer ? lookOf(computer) : LOOK_FROM_CSS}
          onBroken={() => current && setBroken(current.image)}
        />
      </div>
    </>
  )
}

/**
 * What a background changes on the page around it. Captions and descriptions stand directly on the
 * picture; doubled selectors win over the theme in globals.css whatever the order.
 */
function pageCss(background: SystemBackground | null): string {
  if (!background) return '[data-custom-background]{display:none}'
  const text = backdropText(background.dim)
  const look = lookOf(background)
  return (
    `body::before,[data-drawn-background]{display:none}` +
    `:root:root,:root [data-accent]{--muted-foreground:oklch(${text.light} calc(0.012*var(--k)) var(--h))}` +
    `:root.dark,:root.dark [data-accent]{--muted-foreground:oklch(${text.dark} calc(0.01*var(--k)) var(--h))}` +
    `[data-custom-background]{--bg-inset:${look.inset};--bg-filter:${look.filter};` +
    `--bg-position:${look.objectPosition};--bg-dim:${look.dim}}`
  )
}

interface Look {
  inset: string
  filter: string
  objectPosition: string
  dim: number | string
}

const lookOf = ({ dim, blur, x, y }: BackgroundOptions): Look => ({
  // Beyond the edges, where a blur would otherwise let the page shine through.
  inset: `${-2 * blur}px`,
  filter: blur > 0 ? `blur(${blur}px)` : 'none',
  objectPosition: `${x}% ${y}%`,
  dim: dim / 100,
})

/** When devices differ, `pageCss` has the look of each. */
const LOOK_FROM_CSS: Look = {
  inset: 'var(--bg-inset)',
  filter: 'var(--bg-filter)',
  objectPosition: 'var(--bg-position)',
  dim: 'var(--bg-dim)',
}

/** One background with fixed options, for the preview. Fills its positioned parent. */
export function BackgroundPreview({
  options,
  ...files
}: {
  image: string
  video: string | null
  options: BackgroundOptions
}) {
  return <BackgroundLayers {...files} look={lookOf(options)} />
}

/** Picture, video on top of it once it plays, and the dim layer. Fills its positioned parent. */
function BackgroundLayers({
  image,
  small,
  phone,
  video,
  look,
  onBroken,
}: {
  image: string
  /** The same picture for small windows */
  small?: string
  /** Another picture for phones */
  phone?: string
  video: string | null
  look: Look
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
  const { inset, filter, objectPosition, dim } = look
  return (
    <>
      <div className="absolute" style={{ inset, filter }}>
        <picture>
          {phone && <source media={PHONE_MEDIA} srcSet={phone} />}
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
      <div data-dim="" className="absolute inset-0 bg-background" style={{ opacity: dim }} />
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
