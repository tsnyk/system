/**
 * Justified rows of photos: every row fills the width, keeps each photo's shape, and is close
 * to the target height. A last row that is not full keeps the target height instead of stretching.
 */

export interface Box {
  index: number
  width: number
  height: number
}

export interface Row {
  height: number
  boxes: Box[]
}

const MIN_RATIO = 0.4
const MAX_RATIO = 3

export function justify(
  ratios: readonly number[],
  { width, rowHeight, gap }: { width: number; rowHeight: number; gap: number },
): Row[] {
  const rows: Row[] = []
  if (width <= 0) return rows
  let start = 0
  let sum = 0
  for (let i = 0; i < ratios.length; i++) {
    sum += clampRatio(ratios[i])
    const count = i - start + 1
    const fullHeight = (width - gap * (count - 1)) / sum
    if (fullHeight <= rowHeight) {
      rows.push(row(ratios, start, i, Math.max(fullHeight, rowHeight * 0.5)))
      start = i + 1
      sum = 0
    }
  }
  if (start < ratios.length) rows.push(row(ratios, start, ratios.length - 1, rowHeight))
  return rows
}

function row(ratios: readonly number[], from: number, to: number, height: number): Row {
  const boxes: Box[] = []
  for (let i = from; i <= to; i++) {
    boxes.push({ index: i, height, width: clampRatio(ratios[i]) * height })
  }
  return { height, boxes }
}

function clampRatio(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 1
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio))
}

/** A first guess at the height of a month that is not loaded yet, so scrolling stays steady. */
export function estimateHeight(
  count: number,
  { width, rowHeight, gap }: { width: number; rowHeight: number; gap: number },
) {
  if (width <= 0) return count * rowHeight
  const perRow = Math.max(1, Math.floor((width + gap) / (rowHeight * 1.3 + gap)))
  return Math.ceil(count / perRow) * (rowHeight + gap)
}
