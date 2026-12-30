/** The size of a glass surface in CSS pixels. */
export interface LensSize {
  width: number
  height: number
  radius: number
}

/** How far inside the edge the background still bends. Small surfaces keep a flat middle. */
export const lensBand = ({ width, height }: LensSize) => Math.min(24, Math.min(width, height) / 3)

/**
 * A displacement map for <feDisplacementMap>, as an SVG: red says how far to bend sideways and blue
 * how far up or down. Mid-grey bends nothing, so only the edges act as a lens.
 */
export function lensMap(size: LensSize): string {
  const { width, height } = size
  const band = lensBand(size)
  const radius = Math.max(0, Math.min(size.radius, width / 2, height / 2) - band / 2)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<defs><linearGradient id="x"><stop stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient>` +
    `<linearGradient id="y" x2="0" y2="1"><stop stop-color="#000"/><stop offset="1" stop-color="#00f"/></linearGradient>` +
    `<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${band / 3}"/></filter></defs>` +
    `<rect width="100%" height="100%" fill="url(#x)"/>` +
    `<rect width="100%" height="100%" fill="url(#y)" style="mix-blend-mode:screen"/>` +
    `<rect x="${band / 2}" y="${band / 2}" width="${width - band}" height="${height - band}" rx="${radius}" fill="#800080" filter="url(#b)"/>` +
    `</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
