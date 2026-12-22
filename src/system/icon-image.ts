import sharp from 'sharp'

/** The message is meant for the user. */
export class IconError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IconError'
  }
}

export const MAX_ICON_BYTES = 5 * 1024 * 1024
const FORMATS = new Set(['png', 'jpeg', 'webp', 'svg', 'gif', 'heif'])

/** Any uploaded picture as a square PNG without metadata; what is not square gets clear edges. */
export async function processIcon(data: Buffer, size: number): Promise<Buffer> {
  if (data.length > MAX_ICON_BYTES)
    throw new IconError('This image is too large. The limit is 5 MB.')
  try {
    const options = { limitInputPixels: 50_000_000, failOn: 'error' as const }
    const { format, width = 0, height = 0 } = await sharp(data, options).metadata()
    if (!format || !FORMATS.has(format)) throw new Error('format')
    // An SVG is drawn at the size it is needed, not enlarged afterwards.
    const density =
      format === 'svg'
        ? Math.min(
            2400,
            Math.max(72, Math.ceil((72 * size) / Math.max(1, Math.min(width, height)))),
          )
        : undefined
    return await sharp(data, { ...options, density })
      .autoOrient()
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer()
  } catch {
    throw new IconError('This image cannot be read. Use a PNG, JPEG, WebP or SVG.')
  }
}
