import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

/**
 * Symmetric encryption for secrets stored in the database (git remote tokens).
 * AES-256-GCM with a key derived from PAYLOAD_SECRET, so a database dump alone
 * does not reveal the credentials. Format: `v1:<iv>:<tag>:<ciphertext>` (base64url).
 */
const VERSION = 'v1'

function key(secret = process.env.PAYLOAD_SECRET): Buffer {
  if (!secret) throw new Error('PAYLOAD_SECRET is not set')
  return createHash('sha256').update(`${secret}:secret-box`).digest()
}

export function encryptSecret(plain: string, secret?: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [VERSION, iv, tag, data]
    .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
    .join(':')
}

export function decryptSecret(sealed: string, secret?: string): string {
  const [version, iv, tag, data] = sealed.split(':')
  if (version !== VERSION || !iv || !tag || data === undefined)
    throw new Error('Unrecognized secret format')
  const decipher = createDecipheriv('aes-256-gcm', key(secret), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([
    decipher.update(Buffer.from(data, 'base64url')),
    decipher.final(),
  ]).toString('utf8')
}
