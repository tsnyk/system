/**
 * SHA-1, piece by piece. The browser's own (crypto.subtle) needs the whole file in memory and is
 * only there on https, so large files use this one. Immich knows its files by their SHA-1.
 */
export class Sha1 {
  private readonly state = new Uint32Array([
    0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0,
  ])
  private readonly words = new Uint32Array(80)
  private readonly rest = new Uint8Array(64)
  private restLength = 0
  private length = 0

  update(data: Uint8Array): this {
    this.length += data.length
    let at = 0
    if (this.restLength > 0) {
      at = Math.min(64 - this.restLength, data.length)
      this.rest.set(data.subarray(0, at), this.restLength)
      this.restLength += at
      if (this.restLength < 64) return this
      this.block(this.rest, 0)
      this.restLength = 0
    }
    for (; at + 64 <= data.length; at += 64) this.block(data, at)
    this.rest.set(data.subarray(at))
    this.restLength = data.length - at
    return this
  }

  digest(): Uint8Array<ArrayBuffer> {
    const bits = this.length * 8
    const padding = new Uint8Array((this.restLength < 56 ? 64 : 128) - this.restLength)
    padding[0] = 0x80
    const view = new DataView(padding.buffer)
    view.setUint32(padding.length - 8, Math.floor(bits / 2 ** 32))
    view.setUint32(padding.length - 4, bits >>> 0)
    this.update(padding)
    const out = new Uint8Array(20)
    const result = new DataView(out.buffer)
    this.state.forEach((word, i) => result.setUint32(i * 4, word))
    return out
  }

  private block(data: Uint8Array, at: number) {
    const w = this.words
    for (let i = 0; i < 16; i++, at += 4)
      w[i] = (data[at] << 24) | (data[at + 1] << 16) | (data[at + 2] << 8) | data[at + 3]
    for (let i = 16; i < 80; i++) {
      const mixed = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]
      w[i] = (mixed << 1) | (mixed >>> 31)
    }
    let [a, b, c, d, e] = this.state
    for (let i = 0; i < 80; i++) {
      const f =
        i < 20
          ? ((b & c) | (~b & d)) + 0x5a827999
          : i < 40
            ? (b ^ c ^ d) + 0x6ed9eba1
            : i < 60
              ? ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc
              : (b ^ c ^ d) + 0xca62c1d6
      const next = (((a << 5) | (a >>> 27)) + f + e + w[i]) | 0
      e = d
      d = c
      c = (b << 30) | (b >>> 2)
      b = a
      a = next
    }
    this.state[0] += a
    this.state[1] += b
    this.state[2] += c
    this.state[3] += d
    this.state[4] += e
  }
}

const SLICE = 4 * 1024 * 1024
const WHOLE_UP_TO = 100 * 1024 * 1024

/** The SHA-1 of a file as base64. Large files are read in slices, so the page stays usable. */
export async function fileSha1(file: Blob, signal?: AbortSignal): Promise<string> {
  if (file.size <= WHOLE_UP_TO && globalThis.crypto?.subtle) {
    return base64(new Uint8Array(await crypto.subtle.digest('SHA-1', await file.arrayBuffer())))
  }
  const hash = new Sha1()
  for (let at = 0; at < file.size; at += SLICE) {
    signal?.throwIfAborted()
    hash.update(new Uint8Array(await file.slice(at, at + SLICE).arrayBuffer()))
  }
  return base64(hash.digest())
}

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
