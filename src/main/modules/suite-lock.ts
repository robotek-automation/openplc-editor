/**
 * THE SUITE'S OWN PASSWORD: asked when the RoboPLC Suite opens, before anything else. It is not the
 * board password (that one is typed to connect and, in dev mode, kept encrypted -- never shown).
 *
 * Only a salted PBKDF2-HMAC-SHA256 hash is kept ("<salt hex>:<hash hex>", 100000 rounds):
 *   - the one set in Settings, in suite-password.json in this user's app data (kept by updates);
 *   - else the Suite's default, which the Suite's launcher hands over in ROBOPLC_SUITE_PASSWORD_PBKDF2.
 * With neither (the editor started on its own, a development run) nothing is asked.
 * Five wrong tries in a minute refuse the rest of that minute.
 */
import { pbkdf2Sync, randomBytes, timingSafeEqual } from 'crypto'
import { app } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'

const ROUNDS = 100000
const MIN_LENGTH = 6

const file = () => join(app.getPath('userData'), 'suite-password.json')

function storedHash(): string {
  try {
    return String((JSON.parse(readFileSync(file(), 'utf8')) as { pbkdf2?: string }).pbkdf2 || '')
  } catch {
    return ''
  }
}

function hashInForce(): string {
  return storedHash() || process.env.ROBOPLC_SUITE_PASSWORD_PBKDF2 || ''
}

function matches(password: string, salted: string): boolean {
  const [saltHex, hashHex] = salted.split(':')
  if (!saltHex || !hashHex) return false
  const want = new Uint8Array(Buffer.from(hashHex, 'hex'))
  const salt = new Uint8Array(Buffer.from(saltHex, 'hex'))
  const got = new Uint8Array(pbkdf2Sync(String(password || ''), salt, ROUNDS, want.length, 'sha256'))
  return want.length > 0 && timingSafeEqual(got, want)
}

let unlocked = false
const fails: number[] = []

/** A counted try: false while locked out or wrong. */
function attempt(password: string): boolean | 'locked' {
  const now = Date.now()
  while (fails.length && now - fails[0] > 60_000) fails.shift()
  if (fails.length >= 5) return 'locked'
  const salted = hashInForce()
  const ok = !!password && !!salted && matches(password, salted)
  if (!ok) fails.push(now)
  return ok
}

export const suiteLock = {
  status: () => {
    const required = !!hashInForce()
    return { required, unlocked: unlocked || !required }
  },

  unlock: (password: string) => {
    if (!hashInForce()) return { success: true }
    const r = attempt(password)
    if (r === 'locked') return { success: false, error: 'Too many wrong tries: wait a minute' }
    if (!r) return { success: false, error: 'Wrong password' }
    unlocked = true
    return { success: true }
  },

  change: (current: string, next: string) => {
    const r = attempt(current)
    if (r === 'locked') return { success: false, error: 'Too many wrong tries: wait a minute' }
    if (!r) return { success: false, error: 'The current password is wrong' }
    if (String(next || '').length < MIN_LENGTH) {
      return { success: false, error: `The new password needs at least ${MIN_LENGTH} characters` }
    }
    const salt = randomBytes(16)
    const hash = pbkdf2Sync(next, new Uint8Array(salt), ROUNDS, 32, 'sha256')
    const tmp = file() + '.tmp'
    writeFileSync(tmp, JSON.stringify({ pbkdf2: `${salt.toString('hex')}:${hash.toString('hex')}` }, null, 2))
    renameSync(tmp, file())
    return { success: true }
  },
}
