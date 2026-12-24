/** The own background behind the pages, set on /-/customization. Safe for the browser. */

export interface BackgroundOptions {
  /** How much of the page's own background colour lies over the picture, in percent */
  dim: number
  /** In pixels of the screen */
  blur: number
  /** The point of the picture that stays in view, in percent from the left and the top */
  x: number
  y: number
}

/** Random file names in BACKGROUND_DIR */
export interface BackgroundFiles {
  image: string
  /** The same picture for phones */
  small: string
  /** Then `image` is its still picture */
  video: string | null
}

export type SystemBackground = BackgroundFiles & BackgroundOptions

/** Tablets count as computers. */
export type BackgroundDevice = 'computer' | 'phone'

/** What each device shows. Null: the built-in background. */
export interface SystemBackgrounds {
  computer: SystemBackground | null
  phone: SystemBackground | null | 'same'
}

export const NO_BACKGROUNDS: SystemBackgrounds = { computer: null, phone: 'same' }

export const backgroundFor = (backgrounds: SystemBackgrounds, device: BackgroundDevice) =>
  device === 'phone' && backgrounds.phone !== 'same' ? backgrounds.phone : backgrounds.computer

/** A phone, upright or on its side. A narrow window on a computer is not one. */
export const PHONE_MEDIA = '(pointer: coarse) and ((max-width: 767px) or (max-height: 500px))'

/**
 * With 70 percent, all text on the page keeps a contrast of 4.5:1 even on a black picture in light mode or a
 * white one in dark mode (see `backdropText`).
 */
export const BACKGROUND_DEFAULTS: BackgroundOptions = { dim: 70, blur: 0, x: 50, y: 50 }
export const MAX_DIM = 95
export const MAX_BLUR = 40
/** Below this, some pictures make text hard to read, whatever its colour. */
export const READABLE_DIM = 55

/** Both stay below what one request may carry (100 MB, next.config.ts). */
export const MAX_BACKGROUND_IMAGE_MB = 40
export const MAX_BACKGROUND_VIDEO_MB = 95

export const BACKGROUND_FILE = /^[0-9a-f-]{36}\.(webp|mp4|webm)$/

export const BACKGROUND_URL = '/-/customization/background'
/** A new file always has a new name, so browsers may keep these for good. */
export const backgroundSrc = (file: string) => `${BACKGROUND_URL}/${file}`

/**
 * The muted text of a page (descriptions, captions) as lightness for light and dark mode. The usual
 * grey is made for a plain background; over a picture it moves towards the normal text colour.
 */
export const backdropText = (dim: number) =>
  dim >= BACKGROUND_DEFAULTS.dim ? { light: 0.36, dark: 0.85 } : { light: 0.24, dark: 0.94 }
