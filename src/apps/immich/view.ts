/**
 * How the photo timelines look. Kept in a cookie (per browser), read by the Immich layout so
 * the first render already has it.
 */
export const VIEW_COOKIE = 'immich_view'

/** Whether the side navigation of the full page only shows icons. */
export const NAV_COOKIE = 'immich_nav'

export const GROUPINGS = {
  month: { label: 'Month', description: 'One block per month, no dates in between.' },
  'month-day': { label: 'Month and day', description: 'Months, with each day under its date.' },
  day: { label: 'Day', description: 'Each day on its own, with its full date.' },
} as const

export const SIZES = {
  small: { label: 'Small', description: 'More photos on screen.', scale: 0.7 },
  medium: { label: 'Medium', description: 'The default.', scale: 1 },
  large: { label: 'Large', description: 'Bigger photos, fewer per row.', scale: 1.4 },
} as const

export interface ImmichView {
  group: keyof typeof GROUPINGS
  size: keyof typeof SIZES
}

export const DEFAULT_VIEW: ImmichView = { group: 'month-day', size: 'medium' }

/** Reads the cookie's value; anything unknown falls back to the default. */
export function parseView(value: string | undefined): ImmichView {
  let raw: Partial<Record<keyof ImmichView, unknown>> = {}
  try {
    raw = value ? JSON.parse(value) : {}
  } catch {
    raw = {}
  }
  return {
    group:
      typeof raw.group === 'string' && raw.group in GROUPINGS
        ? (raw.group as ImmichView['group'])
        : DEFAULT_VIEW.group,
    size:
      typeof raw.size === 'string' && raw.size in SIZES
        ? (raw.size as ImmichView['size'])
        : DEFAULT_VIEW.size,
  }
}
