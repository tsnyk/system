/** Languages every post can be written in, whatever is set on the AI page. */
export const POST_LOCALES = ['en', 'th'] as const

/** All languages of a post: the source language first, then the fixed ones, then the configured ones. */
export function postLocales(sourceLocale: string, configured: readonly string[] = []): string[] {
  return [...new Set([sourceLocale, ...POST_LOCALES, ...configured])]
}

/** "th" → "Thai". The UI is in English, so names are too (and the server and browser agree). */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames('en', { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}
