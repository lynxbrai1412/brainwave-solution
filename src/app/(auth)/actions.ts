"use server"

import { createHash, randomBytes } from "node:crypto"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { hashPassword, verifyPassword, MAX_FAILED_LOGINS, LOCKOUT_MINUTES } from "@/lib/server/auth"
import { createSession, destroySession, MFA_COOKIE, signToken, verifyToken } from "@/lib/server/session"
import { verifyTotp } from "@/lib/server/totp"
import { audit } from "@/lib/server/audit"
import { enqueueMessage } from "@/lib/server/outbox"
import { STAFF_ROLES } from "@/lib/constants"

const loginSchema = z.object({
  email: z.email("Enter a valid email address").transform((s) => s.toLowerCase().trim()),
  password: z.string().min(1, "Enter your password"),
  next: z.string().optional(),
})

function safeNext(next: string | undefined, isStaff: boolean) {
  if (next && next.startsWith("/") && !next.startsWith("//")) {
    if (isStaff && next.startsWith("/app")) return next
    if (!isStaff && next.startsWith("/portal")) return next
  }
  return isStaff ? "/app" : "/portal"
}

export async function loginAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return fail("Check the highlighted fields", z.flattenError(parsed.error).fieldErrors)
  const { email, password, next } = parsed.data
  const user = await db.user.findUnique({ where: { email } })
  const generic = "Email or password is incorrect."
  if (!user || !user.active) {
    await verifyPassword(password, "$2a$12$CwTycUXWue0Thq9StjUM0uJ8.Gkq0rQZ0Ojz1Z4Y9pGQx0Hc4gq5e") // timing parity
    return fail(generic)
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return fail(`Too many attempts. Try again after ${user.lockedUntil.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}, or reset your password.`)
  }
  const ok = await verifyPassword(password, user.passwordHash)
  if (!ok) {
    const failed = user.failedLogins + 1
    const lock = failed >= MAX_FAILED_LOGINS
    await db.user.update({
      where: { id: user.id },
      data: { failedLogins: lock ? 0 : failed, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null },
    })
    if (lock) await audit({ action: "auth.lockout", entityType: "User", entityId: user.id, summary: `Account locked after ${MAX_FAILED_LOGINS} failed attempts`, source: "automation" })
    return fail(generic)
  }
  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } })
  const isStaff = user.roles.some((r) => STAFF_ROLES.includes(r))
  if (user.mfaEnabled && user.mfaSecret) {
    const token = await signToken({ uid: user.id, purpose: "mfa", next: safeNext(next, isStaff) }, "5m")
    const jar = await cookies()
    jar.set(MFA_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 300, path: "/" })
    redirect("/login/mfa")
  }
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  await createSession(user.id, user.sessionVersion)
  await audit({ action: "auth.login", entityType: "User", entityId: user.id, summary: `${user.name} signed in` })
  redirect(safeNext(next, isStaff))
}

export async function mfaAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const jar = await cookies()
  const pending = await verifyToken<{ uid: string; purpose: string; next: string }>(jar.get(MFA_COOKIE)?.value)
  if (!pending || pending.purpose !== "mfa") return fail("Your sign-in session expired. Please sign in again.")
  const user = await db.user.findUnique({ where: { id: pending.uid } })
  if (!user?.mfaSecret || !user.active) return fail("Sign in again.")
  const code = String(fd.get("code") ?? "")
  if (!verifyTotp(user.mfaSecret, code)) {
    await audit({ action: "auth.mfa_failed", entityType: "User", entityId: user.id, summary: "Incorrect MFA code" })
    return fail("That code is not valid. Check your authenticator app and try again.")
  }
  jar.delete(MFA_COOKIE)
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  await createSession(user.id, user.sessionVersion)
  await audit({ action: "auth.login", entityType: "User", entityId: user.id, summary: `${user.name} signed in with MFA` })
  redirect(pending.next || "/app")
}

export async function logoutAction() {
  await destroySession()
  redirect("/login")
}

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex")

export async function forgotPasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult<{ devLink?: string }>> {
  const email = String(fd.get("email") ?? "").toLowerCase().trim()
  const okMsg = "If an account exists for that email, we've sent a reset link. It expires in 30 minutes."
  const user = await db.user.findUnique({ where: { email } })
  if (!user || !user.active) return { ok: true, message: okMsg }
  const token = randomBytes(32).toString("base64url")
  await db.passwordReset.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60_000) } })
  const link = `${process.env.APP_URL ?? "http://localhost:3000"}/reset-password/${token}`
  await enqueueMessage({
    template: "password_reset",
    recipient: user.email,
    subject: "Reset your Study Sprouts password",
    body: `Use this link to choose a new password (valid for 30 minutes): ${link}`,
    idempotencyKey: `reset-${hashToken(token)}`,
  })
  return { ok: true, message: okMsg, data: process.env.NODE_ENV !== "production" ? { devLink: `/reset-password/${token}` } : undefined }
}

const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number")

export async function resetPasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const token = String(fd.get("token") ?? "")
  const pw = passwordSchema.safeParse(fd.get("password"))
  if (!pw.success) return fail(pw.error.issues[0]!.message)
  if (fd.get("password") !== fd.get("confirm")) return fail("Passwords do not match")
  const rec = await db.passwordReset.findUnique({ where: { tokenHash: hashToken(token) } })
  if (!rec || rec.usedAt || rec.expiresAt < new Date()) return fail("This reset link is invalid or has expired.")
  await db.$transaction([
    db.passwordReset.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
    // Bump sessionVersion: all existing sessions are revoked.
    db.user.update({ where: { id: rec.userId }, data: { passwordHash: await hashPassword(pw.data), failedLogins: 0, lockedUntil: null, sessionVersion: { increment: 1 } } }),
  ])
  await audit({ action: "auth.password_reset", entityType: "User", entityId: rec.userId, summary: "Password reset via emailed link" })
  redirect("/login?reset=1")
}

const registerSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(60),
  lastName: z.string().trim().min(1, "Required").max(60),
  email: z.email("Enter a valid email").transform((s) => s.toLowerCase().trim()),
  phone: z.string().trim().max(30).optional(),
  password: passwordSchema,
  confirm: z.string(),
  privacy: z.literal("on", { error: "Please confirm you have read the privacy notice" }),
})

/** Parent self-registration. Links to an existing guardian record (from an enquiry/trial) by email. */
export async function registerAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  const parsed = registerSchema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return fail("Check the highlighted fields", z.flattenError(parsed.error).fieldErrors)
  const d = parsed.data
  if (d.password !== d.confirm) return fail("Passwords do not match", { confirm: ["Passwords do not match"] })
  const exists = await db.user.findUnique({ where: { email: d.email } })
  if (exists) return fail("An account already exists for this email. Try signing in or resetting your password.")
  const user = await db.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { email: d.email, name: `${d.firstName} ${d.lastName}`, passwordHash: await hashPassword(d.password), roles: ["PARENT"] },
    })
    const existing = await tx.guardian.findFirst({ where: { email: d.email, userId: null }, orderBy: { createdAt: "asc" } })
    const g = existing
      ? await tx.guardian.update({ where: { id: existing.id }, data: { userId: u.id, phone: existing.phone ?? d.phone } })
      : await tx.guardian.create({ data: { userId: u.id, firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone } })
    const privacy = await tx.policyVersion.findFirst({ where: { type: "PRIVACY", isCurrent: true } })
    await tx.consent.create({ data: { guardianId: g.id, type: "PRIVACY", policyVersionId: privacy?.id, granted: true, method: "REGISTRATION" } })
    return u
  })
  await audit({ action: "auth.register", entityType: "User", entityId: user.id, summary: `Parent account created for ${user.email}` })
  await createSession(user.id, user.sessionVersion)
  redirect("/portal")
}
