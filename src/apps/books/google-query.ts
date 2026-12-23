import type { FormValues } from './form'

const numbers = (text: string) => (text.match(/\d+/g) ?? []).map(Number)

/** The title, with the series and the volume unless it names them already. '' without a title. */
export function googleQuery({
  title,
  series,
  volumeNumber,
}: Pick<FormValues, 'title' | 'series' | 'volumeNumber'>): string {
  if (!title) return ''
  const names = (part: string) => title.toLowerCase().includes(part.toLowerCase())
  const hasVolume = /^\d+$/.test(volumeNumber)
    ? numbers(title).includes(Number(volumeNumber)) // "1" is not in "Name 10", but in "Name 01"
    : names(volumeNumber)
  return [title, !names(series) && series, !hasVolume && volumeNumber].filter(Boolean).join(' ')
}
