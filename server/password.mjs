import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const settings = { N: 2 ** 16, r: 8, p: 2, maxmem: 80 * 1024 * 1024 }
const unknownPassword =
  '00000000000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000'

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const key = await derive(password, salt, 32, settings)
  return `${salt}:${key.toString('hex')}`
}

export async function verifyPassword(password, hash = unknownPassword) {
  const [salt, key] = hash.split(':')
  const actual = await derive(password, salt, 32, settings)
  return timingSafeEqual(actual, Buffer.from(key, 'hex'))
}
