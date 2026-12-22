/** The private part of the system. Everything below it needs a session (or, for APIs, a key). */
export const DASHBOARD_PATH = '/-'

/** An app's pages; its API is at `<this>/api`. */
export const appPath = (slug: string) => `${DASHBOARD_PATH}/${slug}`
