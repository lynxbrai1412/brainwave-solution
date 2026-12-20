import "server-only"
import { SignJWT, jwtVerify } from "jose"
import { cookies } from "next/headers"

export const SESSION_COOKIE = "ss_session"
export const MFA_COOKIE = "ss_mfa_pending"
const SESSION_HOURS = 8

function secret() {
  const s = process.env.AUTH_SECRET
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars)")
  return new TextEncoder().encode(s)
}

export type SessionPayload = { uid: string; sv: number }

export async function signToken(payload: Record<string, unknown>, expiresIn: string) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret())
}

export async function verifyToken<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret())
    return payload as T
  } catch {
    return null
  }
}

export async function createSession(uid: string, sessionVersion: number) {
  const token = await signToken({ uid, sv: sessionVersion }, `${SESSION_HOURS}h`)
  const jar = await cookies()
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  })
}

export async function readSession(): Promise<SessionPayload | null> {
  const jar = await cookies()
  return verifyToken<SessionPayload>(jar.get(SESSION_COOKIE)?.value)
}

export async function destroySession() {
  const jar = await cookies()
  jar.delete(SESSION_COOKIE)
  jar.delete(MFA_COOKIE)
}
