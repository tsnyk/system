export const MAX_NAME_LENGTH = 40
/** The accent is stored as an OKLCH hue only, so text keeps its contrast with every choice. */
export const MAX_ACCENT_HUE = 359

/** A hue from the form, `null` for "default", `undefined` when absent, `false` when invalid. */
export function parseAccentHue(
  value: FormDataEntryValue | null,
): number | null | undefined | false {
  if (value === null) return undefined
  if (value === 'default') return null
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value)) return false
  const hue = Number(value)
  return hue <= MAX_ACCENT_HUE && hue
}
