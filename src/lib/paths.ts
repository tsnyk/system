/** The private part of the system. Everything below it needs a session (or, for APIs, a key). */
export const DASHBOARD_PATH = '/-'

/** The Bookcheck web app: one full page outside the shell, installable, with its own sign-in page. */
export const BOOKCHECK_PATH = '/bookcheck'
export const BOOKCHECK_SIGN_IN_PATH = `${BOOKCHECK_PATH}/sign-in`

/** The Immich app as a full page of its own: the pages of /-/immich without the dashboard around them. */
export const IMMICH_FULL_PATH = '/immich'
export const IMMICH_SIGN_IN_PATH = `${IMMICH_FULL_PATH}/sign-in`

/** The public status page. On the host of STATUS_URL it is at `/`. */
export const STATUS_PATH = '/status'
/** Its data, for the page to refresh itself. */
export const STATUS_DATA_PATH = `${STATUS_PATH}/data`
/** The hours of one day of one monitor: `?monitor=1&day=2026-12-25`. */
export const STATUS_DAY_PATH = `${STATUS_DATA_PATH}/day`
export const STATUS_MANIFEST_PATH = `${STATUS_PATH}/manifest.webmanifest`

/** An app's pages; its API is at `<this>/api`. */
export const appPath = (slug: string) => `${DASHBOARD_PATH}/${slug}`
