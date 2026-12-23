import type { AssetEdit } from '../../types'

/** The sums behind the photo editor. All in the photo as it was taken, before it is turned. */

/** Parts (0 to 1) of the photo's width and height. */
export interface Crop {
  x: number
  y: number
  width: number
  height: number
}

export interface EditState {
  crop: Crop
  angle: 0 | 90 | 180 | 270
  mirrorX: boolean
  mirrorY: boolean
}

export const WHOLE_PHOTO: Crop = { x: 0, y: 0, width: 1, height: 1 }
export const NO_EDITS: EditState = { crop: WHOLE_PHOTO, angle: 0, mirrorX: false, mirrorY: false }
export type Corner = 'nw' | 'ne' | 'sw' | 'se'

const SMALLEST = 0.03
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** A movement on the screen, as it is on the photo below the turning and mirroring. */
export function toPhoto(
  dx: number,
  dy: number,
  { angle, mirrorX, mirrorY }: Pick<EditState, 'angle' | 'mirrorX' | 'mirrorY'>,
): [number, number] {
  const x = mirrorX ? -dx : dx
  const y = mirrorY ? -dy : dy
  switch (angle) {
    case 90:
      return [y, -x]
    case 180:
      return [-x, -y]
    case 270:
      return [-y, x]
    default:
      return [x, y]
  }
}

export function moveCrop(crop: Crop, dx: number, dy: number): Crop {
  return {
    ...crop,
    x: clamp(crop.x + dx, 0, 1 - crop.width),
    y: clamp(crop.y + dy, 0, 1 - crop.height),
  }
}

/** Drags a corner; the opposite one stays. `shape` is width ÷ height in parts, or null for any. */
export function resizeCrop(
  crop: Crop,
  corner: Corner,
  dx: number,
  dy: number,
  shape: number | null,
): Crop {
  const west = corner.endsWith('w')
  const north = corner.startsWith('n')
  const fixedX = west ? crop.x + crop.width : crop.x
  const fixedY = north ? crop.y + crop.height : crop.y
  const roomX = west ? fixedX : 1 - fixedX
  const roomY = north ? fixedY : 1 - fixedY
  let width = clamp(crop.width + (west ? -dx : dx), SMALLEST, roomX)
  let height = clamp(crop.height + (north ? -dy : dy), SMALLEST, roomY)
  if (shape) {
    width = Math.min(width, roomX, roomY * shape)
    height = width / shape
  }
  return { x: west ? fixedX - width : fixedX, y: north ? fixedY - height : fixedY, width, height }
}

/** The largest crop of this shape, in the middle of the present one. */
export function shapeCrop(crop: Crop, shape: number | null): Crop {
  if (!shape) return crop
  const width = Math.min(1, shape)
  const height = width / shape
  return {
    width,
    height,
    x: clamp(crop.x + crop.width / 2 - width / 2, 0, 1 - width),
    y: clamp(crop.y + crop.height / 2 - height / 2, 0, 1 - height),
  }
}

/** The steps for Immich, which does them one after the other: crop, turn, mirror. */
export function toEdits(state: EditState, width: number, height: number): AssetEdit[] {
  const { crop, angle, mirrorX, mirrorY } = state
  const edits: AssetEdit[] = []
  const x = Math.round(crop.x * width)
  const y = Math.round(crop.y * height)
  const parameters = {
    x,
    y,
    width: clamp(Math.round(crop.width * width), 1, width - x),
    height: clamp(Math.round(crop.height * height), 1, height - y),
  }
  if (parameters.width < width || parameters.height < height) {
    edits.push({ action: 'crop', parameters })
  }
  if (angle) edits.push({ action: 'rotate', parameters: { angle } })
  if (mirrorX) edits.push({ action: 'mirror', parameters: { axis: 'horizontal' } })
  if (mirrorY) edits.push({ action: 'mirror', parameters: { axis: 'vertical' } })
  return edits
}

/** The steps Immich already has, back into the editor. */
export function fromEdits(edits: AssetEdit[], width: number, height: number): EditState {
  const state = { ...NO_EDITS }
  for (const edit of edits) {
    if (edit.action === 'crop') {
      const { x, y, width: w, height: h } = edit.parameters
      state.crop = { x: x / width, y: y / height, width: w / width, height: h / height }
    } else if (edit.action === 'rotate') {
      // A turn after mirroring goes the other way round.
      const turn =
        state.mirrorX !== state.mirrorY ? 360 - edit.parameters.angle : edit.parameters.angle
      state.angle = ((state.angle + turn) % 360) as EditState['angle']
    } else if (edit.parameters.axis === 'horizontal') state.mirrorX = !state.mirrorX
    else state.mirrorY = !state.mirrorY
  }
  return state
}
