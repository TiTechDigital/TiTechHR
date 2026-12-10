import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { HttpError } from './http.mjs'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32(buffer) {
  let bits = ''
  for (const byte of buffer) bits += byte.toString(2).padStart(8, '0')
  let out = ''
  for (let i = 0; i < bits.length; i += 5)
    out += ALPHABET[Number.parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]
  return out
}
function unbase32(text) {
  let bits = ''
  for (const c of text) bits += ALPHABET.indexOf(c).toString(2).padStart(5, '0')
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(Number.parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

export function hotp(secret, counter) {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const mac = createHmac('sha1', unbase32(secret)).update(message).digest()
  const offset = mac[19] & 15
  const value =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3]
  return String(value % 1_000_000).padStart(6, '0')
}

/** Returns the matched time step (for replay protection) or null. */
export function verifyTotp(secret, code, lastStep, now = Date.now()) {
  const current = Math.floor(now / 30_000)
  for (const step of [current - 1, current, current + 1]) {
    if (lastStep != null && step <= Number(lastStep)) continue
    const expected = Buffer.from(hotp(secret, step))
    const given = Buffer.from(code)
    if (expected.length === given.length && timingSafeEqual(expected, given))
      return step
  }
  return null
}

export const newSecret = () => base32(randomBytes(20))

function key() {
  const hex = process.env.HR_MFA_KEY
  if (!hex || !/^[a-f0-9]{64}$/i.test(hex))
    throw new HttpError(
      503,
      'Multi-factor authentication is not configured by the operator (HR_MFA_KEY)'
    )
  return Buffer.from(hex, 'hex')
}
export function seal(secret) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('hex')).join(':')
}
export function open(sealed) {
  const [iv, tag, body] = sealed.split(':').map((h) => Buffer.from(h, 'hex'))
  const decipher = createDecipheriv('aes-256-gcm', key(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(body), decipher.final()]).toString(
    'utf8'
  )
}
export const otpauth = (email, secret) =>
  `otpauth://totp/TiTech%20HRMS:${encodeURIComponent(email)}?secret=${secret}&issuer=TiTech%20HRMS&algorithm=SHA1&digits=6&period=30`
