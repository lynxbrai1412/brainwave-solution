"use server"

import { cookies } from "next/headers"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff, hashPassword, verifyPassword } from "@/lib/server/auth"
import { createSession, signToken } from "@/lib/server/session"
import { ENROL_COOKIE, readPendingEnrolment } from "./_lib/enrolment"
import { generateSecret, verifyTotp } from "@/lib/server/totp"
import { audit } from "@/lib/server/audit"

export async function updateProfileAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await assertStaff()
  const name = String(fd.get("name") ?? "").trim()
  if (name.length < 2 || name.length > 80) return fail("Enter your name (2–80 characters).")
  await db.user.update({ where: { id: user.id }, data: { name } })
  await audit({ actor: user, action: "account.profile_update", entityType: "User", entityId: user.id, summary: "Updated own display name" })
  return { ok: true, message: "Profile saved." }
}

const pwSchema = z
  .object({
    current: z.string().min(1, "Enter your current password."),
    next: z.string().min(10, "New password must be at least 10 characters.").max(200),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "New passwords do not match.", path: ["confirm"] })
  .refine((v) => v.next !== v.current, { message: "Choose a password you have not just used.", path: ["next"] })

export async function changePasswordAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await assertStaff()
  const parsed = pwSchema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.")
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } })
  if (!(await verifyPassword(parsed.data.current, row.passwordHash))) {
    await audit({ actor: user, action: "account.password_change_failed", entityType: "User", entityId: user.id, summary: "Password change rejected: wrong current password" })
    return fail("Your current password is incorrect.")
  }
  const updated = await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.next), sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  })
  // Other sessions are revoked by the version bump; keep this one signed in.
  await createSession(user.id, updated.sessionVersion)
  await audit({ actor: user, action: "account.password_change", entityType: "User", entityId: user.id, summary: "Changed own password; other sessions signed out" })
  return { ok: true, message: "Password changed. Other devices have been signed out." }
}

/** Starts (or restarts) MFA enrolment: the pending secret lives only in a signed 10-minute cookie. */
export async function startMfaEnrolmentAction(): Promise<ActionResult> {
  const user = await assertStaff()
  if (user.mfaEnabled) return fail("Two-step verification is already on.")
  const secret = generateSecret()
  const token = await signToken({ uid: user.id, secret, purpose: "mfa-enrol" }, "10m")
  const jar = await cookies()
  jar.set(ENROL_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/app/account", maxAge: 600 })
  await audit({ actor: user, action: "account.mfa_enrol_started", entityType: "User", entityId: user.id, summary: "Started two-step verification enrolment" })
  return { ok: true }
}

export async function confirmMfaEnrolmentAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await assertStaff()
  const secret = await readPendingEnrolment(user.id)
  if (!secret) return fail("Enrolment expired. Start again to get a new code.")
  const code = String(fd.get("code") ?? "").replace(/\s/g, "")
  if (!/^\d{6}$/.test(code) || !verifyTotp(secret, code)) {
    await audit({ actor: user, action: "account.mfa_enrol_failed", entityType: "User", entityId: user.id, summary: "Two-step verification code rejected during enrolment" })
    return fail("That code didn't match. Check your device clock and try the latest code.")
  }
  await db.user.update({ where: { id: user.id }, data: { mfaSecret: secret, mfaEnabled: true } })
  ;(await cookies()).delete({ name: ENROL_COOKIE, path: "/app/account" })
  await audit({ actor: user, action: "account.mfa_enabled", entityType: "User", entityId: user.id, summary: "Two-step verification enabled" })
  return { ok: true, message: "Two-step verification is now on." }
}

export async function cancelMfaEnrolmentAction(): Promise<ActionResult> {
  const user = await assertStaff()
  ;(await cookies()).delete({ name: ENROL_COOKIE, path: "/app/account" })
  await audit({ actor: user, action: "account.mfa_enrol_cancelled", entityType: "User", entityId: user.id, summary: "Cancelled two-step verification enrolment" })
  return { ok: true }
}

export async function disableMfaAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await assertStaff()
  const row = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { mfaEnabled: true, mfaSecret: true, sessionVersion: true } })
  if (!row.mfaEnabled || !row.mfaSecret) return fail("Two-step verification is not on.")
  const code = String(fd.get("code") ?? "").replace(/\s/g, "")
  if (!/^\d{6}$/.test(code) || !verifyTotp(row.mfaSecret, code)) {
    await audit({ actor: user, action: "account.mfa_disable_failed", entityType: "User", entityId: user.id, summary: "Two-step verification disable rejected: wrong code" })
    return fail("That code didn't match.")
  }
  const updated = await db.user.update({
    where: { id: user.id },
    data: { mfaEnabled: false, mfaSecret: null, sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  })
  await createSession(user.id, updated.sessionVersion)
  await audit({ actor: user, action: "account.mfa_disabled", entityType: "User", entityId: user.id, summary: "Two-step verification disabled; other sessions signed out" })
  return { ok: true, message: "Two-step verification is off." }
}
