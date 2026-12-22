/** "3" is one volume, "1-3" an omnibus of several. */
const WHOLE = /^(\d{1,6})(?:\s*[-–]\s*(\d{1,6}))?$/

const range = (from: number, to: number) => (from === to ? `${from}` : `${from}–${to}`)

/**
 * ["1", "2", "3", "5", "พิเศษ"] → owned "1–3, 5, พิเศษ", missing "4".
 * Only gaps between whole numbers count as missing; nobody knows how long a series is.
 */
export function summarizeVolumes(volumes: string[]): { owned: string; missing: string } {
  const spans: [number, number][] = []
  const others = new Set<string>()
  for (const volume of volumes) {
    const text = volume.normalize('NFKC').trim()
    const match = WHOLE.exec(text)
    const from = Number(match?.[1])
    const to = Number(match?.[2] ?? from)
    if (match && from <= to) spans.push([from, to])
    else if (text) others.add(text)
  }
  spans.sort((a, b) => a[0] - b[0])

  const owned: [number, number][] = []
  const missing: string[] = []
  for (const [from, to] of spans) {
    const last = owned.at(-1)
    if (last && from <= last[1] + 1) {
      last[1] = Math.max(last[1], to)
      continue
    }
    if (last) missing.push(range(last[1] + 1, from - 1))
    owned.push([from, to])
  }
  return {
    owned: [...owned.map(([from, to]) => range(from, to)), ...others].join(', '),
    missing: missing.join(', '),
  }
}

/** "3" → "Vol. 3"; "พิเศษ" stays as it is. */
export const volumeLabel = (volume: string) => (/^\d/.test(volume) ? `Vol. ${volume}` : volume)
