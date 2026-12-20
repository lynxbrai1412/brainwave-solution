import "server-only"
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

// RFC 6238 TOTP (SHA-1, 30s, 6 digits) — compatible with standard authenticator apps.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

export function generateSecret(bytes = 20): string {
  const buf = randomBytes(bytes)
  let bits = ""
  for (const b of buf) bits += b.toString(2).padStart(8, "0")
  let out = ""
  for (let i = 0; i + 5 <= bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5), 2)]
  return out
}

function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, "").toUpperCase().replace(/\s/g, "")
  let bits = ""
  for (const c of clean) {
    const v = ALPHABET.indexOf(c)
    if (v < 0) throw new Error("Invalid base32")
    bits += v.toString(2).padStart(5, "0")
  }
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

function hotp(key: Buffer, counter: number): string {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const h = createHmac("sha1", key).update(buf).digest()
  const offset = h[h.length - 1]! & 0xf
  const code = ((h.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0")
  return code
}

export function totpCode(secret: string, at = Date.now()): string {
  return hotp(base32Decode(secret), Math.floor(at / 30_000))
}

export function verifyTotp(secret: string, code: string, window = 1): boolean {
  const clean = code.replace(/\s/g, "")
  if (!/^\d{6}$/.test(clean)) return false
  const key = base32Decode(secret)
  const counter = Math.floor(Date.now() / 30_000)
  for (let w = -window; w <= window; w++) {
    const expected = hotp(key, counter + w)
    if (timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return true
  }
  return false
}

export function otpauthUrl(secret: string, account: string, issuer = "Study Sprouts") {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`
}
