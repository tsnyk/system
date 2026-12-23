/** What the bytes say, whatever the file is called. The first few hundred bytes are enough. */
export function detectImageType(
  data: Buffer,
): 'jpeg' | 'png' | 'gif' | 'webp' | 'avif' | 'heic' | null {
  const ascii = (start: number, end: number) => data.toString('latin1', start, end)
  if (data.length < 16) return null
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpeg'
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png'
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp') {
    // Major brand, version, then compatible brands.
    const size = Math.min(data.readUInt32BE(0), 256)
    const brands = [ascii(8, 12), ...(ascii(16, size).match(/.{4}/gs) ?? [])]
    if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'avif'
    if (brands.some((brand) => /^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(brand))) return 'heic'
  }
  return null
}
