"use server"

import { revalidatePath } from "next/cache"
import { addDays } from "date-fns"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertGuardian, hashPassword, verifyPassword } from "@/lib/server/auth"
import { guardianLearnerLink } from "@/lib/server/access"
import { createSession } from "@/lib/server/session"
import { audit } from "@/lib/server/audit"
import { enqueueMessage } from "@/lib/server/outbox"
import type { ConsentType, DataRequestType } from "@/generated/prisma/enums"

const profileSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  phone: z.string().trim().max(30).optional(),
  preferredContact: z.enum(["EMAIL", "PHONE", "SMS"]),
  language: z.string().trim().min(2).max(40),
  address: z.string().trim().max(300).optional(),
})

export async function updateProfileAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const parsed = profileSchema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message, z.flattenError(parsed.error).fieldErrors)
    const d = parsed.data
    const before = await db.guardian.findUniqueOrThrow({ where: { id: user.guardianId } })
    await db.$transaction([
      db.guardian.update({
        where: { id: user.guardianId },
        data: { firstName: d.firstName, lastName: d.lastName, phone: d.phone || null, preferredContact: d.preferredContact, language: d.language, address: d.address || null },
      }),
      db.user.update({ where: { id: user.id }, data: { name: `${d.firstName} ${d.lastName}` } }),
    ])
    const changed = (["firstName", "lastName", "phone", "preferredContact", "language", "address"] as const).filter((k) => (before[k] ?? "") !== (d[k] ?? ""))
    if (changed.length) {
      await audit({ actor: user, action: "guardian.profile_updated", entityType: "Guardian", entityId: user.guardianId, summary: `Guardian updated own profile (${changed.join(", ")})`, meta: { fields: changed } })
    }
    revalidatePath("/portal/account")
    return { ok: true, message: "Your details have been saved." }
  } catch (e) {
    return fail(e)
  }
}

const OPTIONAL: ConsentType[] = ["MARKETING", "IMAGE_USE", "DIGITAL_ACCESS", "DATA_SHARING"]
const CHILD_LEVEL: ConsentType[] = ["IMAGE_USE", "DIGITAL_ACCESS"]

/** Grant/withdraw an optional permission. Withdrawal applies immediately; tuition is unaffected (PRV-02 / T10). */
export async function setConsentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const type = String(fd.get("type") ?? "") as ConsentType
    const learnerId = (fd.get("learnerId") as string) || null
    const granted = fd.get("granted") === "true"
    if (!OPTIONAL.includes(type)) return fail("This permission can't be changed here.")
    if (CHILD_LEVEL.includes(type)) {
      if (!learnerId) return fail("Choose a child.")
      const link = await guardianLearnerLink(user.guardianId, learnerId)
      if (!link) return fail("Not found")
      if (!link.hasAuthority) return fail("Only a guardian with authority for this child can change this permission.")
    }
    const policy = await db.policyVersion.findFirst({ where: { type, isCurrent: true }, orderBy: { effectiveAt: "desc" } })
    const now = new Date()
    await db.$transaction([
      db.consent.updateMany({
        where: { guardianId: user.guardianId, type, learnerId: CHILD_LEVEL.includes(type) ? learnerId : null, revokedAt: null },
        data: { revokedAt: now },
      }),
      db.consent.create({
        data: { guardianId: user.guardianId, learnerId: CHILD_LEVEL.includes(type) ? learnerId : null, type, policyVersionId: policy?.id ?? null, granted, method: "PORTAL", grantedAt: now },
      }),
    ])
    await audit({ actor: user, action: granted ? "consent.granted" : "consent.withdrawn", entityType: "Consent", entityId: learnerId ?? user.guardianId, summary: `${type} permission ${granted ? "given" : "withdrawn"}${learnerId ? " for a child" : ""} by guardian` })
    revalidatePath("/portal/account")
    return { ok: true, message: granted ? "Permission given. Thank you." : "Permission withdrawn — this takes effect immediately and doesn't affect tuition." }
  } catch (e) {
    return fail(e)
  }
}

/** Accept a required policy (terms/privacy) when missing or superseded. */
export async function acceptPolicyAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const type = String(fd.get("type") ?? "") as ConsentType
    if (type !== "TERMS" && type !== "PRIVACY") return fail("Unknown policy")
    const policy = await db.policyVersion.findFirst({ where: { type, isCurrent: true }, orderBy: { effectiveAt: "desc" } })
    if (!policy) return fail("Policy not available")
    await db.consent.create({ data: { guardianId: user.guardianId, type, policyVersionId: policy.id, granted: true, method: "PORTAL" } })
    await audit({ actor: user, action: "consent.granted", entityType: "Consent", entityId: user.guardianId, summary: `${policy.title} v${policy.version} accepted by guardian` })
    revalidatePath("/portal/account")
    revalidatePath("/portal")
    return { ok: true, message: `${policy.title} accepted.` }
  } catch (e) {
    return fail(e)
  }
}

const REQ_TYPES: DataRequestType[] = ["ACCESS", "RECTIFICATION", "RESTRICTION", "ERASURE", "PORTABILITY"]

export async function dataRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const type = String(fd.get("type") ?? "") as DataRequestType
    const details = String(fd.get("details") ?? "").trim().slice(0, 2000)
    if (!REQ_TYPES.includes(type)) return fail("Choose the type of request.")
    const open = await db.dataRequest.findFirst({ where: { guardianId: user.guardianId, type, status: { in: ["RECEIVED", "IN_PROGRESS"] } } })
    if (open) return fail("You already have an open request of this type. We'll be in touch soon.")
    const req = await db.dataRequest.create({
      data: { guardianId: user.guardianId, type, details: details || null, dueAt: addDays(new Date(), 30) },
    })
    await audit({ actor: user, action: "data_request.created", entityType: "DataRequest", entityId: req.id, summary: `Guardian submitted a ${type.toLowerCase()} request (due ${req.dueAt.toISOString().slice(0, 10)})` })
    const owners = await db.user.findMany({ where: { active: true, roles: { has: "OWNER" } }, select: { email: true } })
    for (const o of owners) {
      await enqueueMessage({
        template: "staff_data_request",
        recipient: o.email,
        subject: "New data protection request",
        body: "A guardian has submitted a data request. Please verify identity and respond within one month.",
        idempotencyKey: `dsr-${req.id}-${o.email}`,
      })
    }
    revalidatePath("/portal/account")
    return { ok: true, message: "Request received. We'll verify it and respond within one month." }
  } catch (e) {
    return fail(e)
  }
}

const pwSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number")

export async function changePasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const current = String(fd.get("current") ?? "")
    const next = pwSchema.safeParse(fd.get("password"))
    if (!next.success) return fail(next.error.issues[0]!.message)
    if (fd.get("password") !== fd.get("confirm")) return fail("New passwords do not match.")
    const u = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    if (!(await verifyPassword(current, u.passwordHash))) return fail("Your current password is incorrect.")
    const updated = await db.user.update({
      where: { id: u.id },
      data: { passwordHash: await hashPassword(next.data), sessionVersion: { increment: 1 } },
    })
    // Other devices are signed out; keep this one signed in.
    await createSession(updated.id, updated.sessionVersion)
    await audit({ actor: user, action: "auth.password_changed", entityType: "User", entityId: u.id, summary: "Password changed; other sessions revoked" })
    return { ok: true, message: "Password updated. You've been signed out on other devices." }
  } catch (e) {
    return fail(e)
  }
}
