import "server-only"
import { cookies } from "next/headers"
import { verifyToken } from "@/lib/server/session"

export const ENROL_COOKIE = "ss_mfa_enrol"

/** The pending (unverified) TOTP secret for this user, from the signed short-lived enrolment cookie. */
export async function readPendingEnrolment(uid: string): Promise<string | null> {
  const jar = await cookies()
  const p = await verifyToken<{ uid: string; secret: string; purpose: string }>(jar.get(ENROL_COOKIE)?.value)
  return p && p.uid === uid && p.purpose === "mfa-enrol" ? p.secret : null
}
