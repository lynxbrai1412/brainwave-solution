"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff, hasRole } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { YEAR_GROUPS } from "@/lib/constants"
import type { YearGroup } from "@/generated/prisma/enums"
import { guardianScope } from "../_shared-c/scope"

function ok(message: string, guardianId?: string): ActionResult {
  revalidatePath("/app/families")
  if (guardianId) revalidatePath(`/app/families/${guardianId}`)
  return { ok: true, message }
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k)
  return typeof v === "string" && v.trim() ? v.trim() : null
}

const contactSchema = z.object({
  guardianId: z.string().min(1),
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  email: z.email("Enter a valid email").transform((s) => s.toLowerCase()),
  phone: z.string().trim().max(30).optional(),
  preferredContact: z.enum(["EMAIL", "PHONE", "SMS"]),
  language: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
})

export async function updateGuardianAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
    const p = contactSchema.safeParse(Object.fromEntries(fd))
    if (!p.success) return fail(p.error.issues[0]!.message)
    const d = p.data
    const before = await db.guardian.findFirst({ where: { id: d.guardianId, ...guardianScope(user) } })
    if (!before) return fail("Family not found")
    const emailChanged = before.email !== d.email
    await db.guardian.update({
      where: { id: d.guardianId },
      data: {
        firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone || null, preferredContact: d.preferredContact,
        language: d.language || "English", address: d.address || null,
        // A changed email must be re-verified before authority changes (REG-09).
        ...(emailChanged ? { verified: false } : {}),
      },
    })
    const changes = (["firstName", "lastName", "email", "phone", "preferredContact", "language", "address"] as const)
      .filter((k) => (before[k] ?? "") !== ((d[k] as string | undefined) ?? ""))
      .map((k) => `${k}: "${before[k] ?? ""}" → "${d[k] ?? ""}"`)
    await audit({ actor: user, action: "guardian.updated", entityType: "Guardian", entityId: d.guardianId, summary: `Contact details updated${changes.length ? ` (${changes.join("; ")})` : ""}`, meta: { changes } })
    return ok(emailChanged ? "Saved — the new email needs re-verification" : "Contact details saved", d.guardianId)
  } catch (e) {
    return fail(e)
  }
}

export async function setVerifiedAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER")
    const guardianId = String(fd.get("guardianId"))
    const verified = fd.get("verified") === "true"
    await db.guardian.update({ where: { id: guardianId }, data: { verified } })
    await audit({ actor: user, action: "guardian.verified", entityType: "Guardian", entityId: guardianId, summary: verified ? "Identity and contact verified by owner" : "Verification removed" })
    return ok(verified ? "Marked as verified" : "Verification removed", guardianId)
  } catch (e) {
    return fail(e)
  }
}

const FLAGS = ["hasAuthority", "isPayer", "receivesReports", "canBook", "canCollect"] as const

/** Owner-only scoped permissions per guardian↔child relationship (IAM-02). */
export async function updateLinkAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER")
    const linkId = String(fd.get("linkId"))
    const before = await db.guardianLearner.findUniqueOrThrow({ where: { id: linkId }, include: { guardian: true, learner: true } })
    const data = Object.fromEntries(FLAGS.map((f) => [f, fd.get(f) === "on"])) as Record<(typeof FLAGS)[number], boolean>
    const relationship = str(fd, "relationship") ?? before.relationship
    if (data.hasAuthority && !before.guardian.verified && !before.hasAuthority)
      return fail("Verify this guardian's identity and contact before granting authority.")
    await db.guardianLearner.update({ where: { id: linkId }, data: { ...data, relationship } })
    const changed = FLAGS.filter((f) => before[f] !== data[f]).map((f) => `${f} ${before[f] ? "on" : "off"} → ${data[f] ? "on" : "off"}`)
    await audit({ actor: user, action: "permission.changed", entityType: "GuardianLearner", entityId: linkId, summary: `${before.guardian.firstName} ${before.guardian.lastName} ↔ ${before.learner.firstName}: ${changed.join(", ") || "no permission change"}${relationship !== before.relationship ? `; relationship → ${relationship}` : ""}`, meta: { before: Object.fromEntries(FLAGS.map((f) => [f, before[f]])), after: data } })
    return ok("Permissions updated", before.guardianId)
  } catch (e) {
    return fail(e)
  }
}

export async function endLinkAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER")
    const linkId = String(fd.get("linkId"))
    const reason = str(fd, "reason")
    if (!reason) return fail("A reason is required")
    const link = await db.guardianLearner.update({ where: { id: linkId }, data: { effectiveTo: new Date() }, include: { guardian: true, learner: true } })
    await audit({ actor: user, action: "permission.ended", entityType: "GuardianLearner", entityId: linkId, summary: `Ended ${link.guardian.firstName} ${link.guardian.lastName}'s link to ${link.learner.firstName}: ${reason}` })
    return ok("Relationship ended — history retained", link.guardianId)
  } catch (e) {
    return fail(e)
  }
}

const linkSchema = z.object({
  learnerId: z.string().min(1, "Choose a child"),
  fromGuardianId: z.string().min(1),
  email: z.email("Enter a valid email").transform((s) => s.toLowerCase()),
  firstName: z.string().trim().max(60).optional(),
  lastName: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(30).optional(),
  relationship: z.string().trim().min(1).max(40),
})

/** Add another guardian (split households, nominee payer) or link an existing one by email. */
export async function linkGuardianAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER")
    const p = linkSchema.safeParse(Object.fromEntries(fd))
    if (!p.success) return fail(p.error.issues[0]!.message)
    const d = p.data
    let g = await db.guardian.findFirst({ where: { email: { equals: d.email, mode: "insensitive" } }, orderBy: { createdAt: "asc" } })
    if (!g) {
      if (!d.firstName || !d.lastName) return fail("No family uses that email yet — enter the guardian's name to create them.")
      g = await db.guardian.create({ data: { firstName: d.firstName, lastName: d.lastName, email: d.email, phone: d.phone || null } })
    }
    const existing = await db.guardianLearner.findUnique({ where: { guardianId_learnerId: { guardianId: g.id, learnerId: d.learnerId } } })
    const flags = Object.fromEntries(FLAGS.map((f) => [f, fd.get(f) === "on"])) as Record<(typeof FLAGS)[number], boolean>
    if (flags.hasAuthority && !g.verified) flags.hasAuthority = false
    if (existing && (!existing.effectiveTo || existing.effectiveTo > new Date())) return fail("That guardian is already linked to this child.")
    if (existing) {
      await db.guardianLearner.update({ where: { id: existing.id }, data: { ...flags, relationship: d.relationship, effectiveFrom: new Date(), effectiveTo: null } })
    } else {
      await db.guardianLearner.create({ data: { guardianId: g.id, learnerId: d.learnerId, relationship: d.relationship, ...flags } })
    }
    const learner = await db.learner.findUniqueOrThrow({ where: { id: d.learnerId } })
    await audit({ actor: user, action: "permission.granted", entityType: "GuardianLearner", entityId: g.id, summary: `Linked ${g.firstName} ${g.lastName} to ${learner.firstName} as ${d.relationship} (${FLAGS.filter((f) => flags[f]).join(", ") || "no permissions"})` })
    return ok(`${g.firstName} ${g.lastName} linked${!g.verified ? " — verify them before granting authority" : ""}`, d.fromGuardianId)
  } catch (e) {
    return fail(e)
  }
}

const LEARNER_FIELDS = ["firstName", "lastName", "preferredName", "school", "yearGroup", "availability", "learningGoals", "phonicsProgramme", "allergies", "medicalNotes", "supportNeeds", "adjustments", "emergencyName", "emergencyPhone", "emergencyRelation", "dateOfBirth"] as const
const GUARDIAN_FIELDS = ["firstName", "lastName", "email", "phone", "address", "preferredContact", "language"] as const
const RESTRICTED_FIELDS = new Set(["allergies", "medicalNotes", "supportNeeds", "adjustments"])

/** Approve (and apply) or reject a material change request; audits old → new (REG-09). */
export async function reviewChangeRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
    const id = String(fd.get("id"))
    const decision = z.enum(["APPROVED", "REJECTED"]).parse(fd.get("decision"))
    const note = str(fd, "note")
    const cr = await db.changeRequest.findUniqueOrThrow({ where: { id } })
    if (cr.status !== "PENDING") return fail("This request has already been reviewed.")
    const field = cr.field.replace(/^(learner|guardian)\./, "")
    const restricted = RESTRICTED_FIELDS.has(field)
    if (restricted && !hasRole(user, "OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")) return fail("Not authorised")
    if (decision === "REJECTED" && !note) return fail("Add a note explaining why the change was not applied.")
    let applied = false
    if (decision === "APPROVED") {
      if (cr.learnerId && (LEARNER_FIELDS as readonly string[]).includes(field)) {
        let value: unknown = cr.newValue
        if (field === "yearGroup") {
          // Parents type free text ("Year 4", "Y4", "reception"); normalise to the enum.
          const t = cr.newValue.trim().toUpperCase()
          const m = t.match(/(?:YEAR|Y)\s*([1-6])\b/)
          const yg = (t.includes("RECEPTION") || t === "R" ? "RECEPTION" : m ? `Y${m[1]}` : t) as YearGroup
          if (!YEAR_GROUPS.includes(yg)) return fail(`"${cr.newValue}" is not a recognisable school year — update the learner record directly.`)
          value = yg
        }
        if (field === "dateOfBirth") {
          const dt = new Date(cr.newValue)
          if (Number.isNaN(dt.getTime())) return fail("Invalid date of birth")
          value = dt
        }
        await db.learner.update({ where: { id: cr.learnerId }, data: { [field]: value || null } as never })
        applied = true
      } else if (!cr.learnerId && (GUARDIAN_FIELDS as readonly string[]).includes(field)) {
        await db.guardian.update({ where: { id: cr.guardianId }, data: { [field]: cr.newValue || null, ...(field === "email" ? { verified: false } : {}) } as never })
        applied = true
      }
    }
    await db.changeRequest.update({
      where: { id },
      data: { status: decision, reviewedBy: user.id, reviewedAt: new Date(), note: note ?? (decision === "APPROVED" && !applied ? "Approved — apply manually (field not auto-mapped)" : null) },
    })
    await audit({
      actor: user, action: `change_request.${decision.toLowerCase()}`, entityType: cr.learnerId ? "Learner" : "Guardian", entityId: cr.learnerId ?? cr.guardianId,
      summary: `${decision === "APPROVED" ? (applied ? "Applied" : "Approved") : "Rejected"} change to ${field}${restricted ? " (restricted field — values withheld)" : `: "${cr.oldValue ?? ""}" → "${cr.newValue}"`}`,
      restricted,
      meta: restricted ? { field } : { field, oldValue: cr.oldValue, newValue: cr.newValue },
    })
    return ok(decision === "APPROVED" ? (applied ? "Change applied" : "Approved — apply the change manually") : "Change rejected", cr.guardianId)
  } catch (e) {
    return fail(e)
  }
}

export async function updateDataRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "SAFEGUARDING_LEAD")
    const id = String(fd.get("id"))
    const status = z.enum(["RECEIVED", "IN_PROGRESS", "COMPLETED", "REFUSED"]).parse(fd.get("status"))
    const resolution = str(fd, "resolution")
    if ((status === "COMPLETED" || status === "REFUSED") && !resolution) return fail("Record the resolution and rationale.")
    const r = await db.dataRequest.update({
      where: { id },
      data: { status, resolution, resolvedAt: status === "COMPLETED" || status === "REFUSED" ? new Date() : null },
    })
    await audit({ actor: user, action: "data_request.updated", entityType: "DataRequest", entityId: id, summary: `${r.type} request → ${status}${resolution ? `: ${resolution}` : ""}` })
    return ok("Data request updated", r.guardianId)
  } catch (e) {
    return fail(e)
  }
}

/** Deactivate / reactivate a family without losing history (REG-07). */
export async function setFamilyActiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER")
    const guardianId = String(fd.get("guardianId"))
    const activate = fd.get("activate") === "true"
    const reason = str(fd, "reason")
    if (!reason) return fail("A reason is required")
    const g = await db.guardian.findUniqueOrThrow({ where: { id: guardianId }, include: { links: { where: { hasAuthority: true } } } })
    const learnerIds = g.links.map((l) => l.learnerId)
    await db.$transaction(async (tx) => {
      if (g.userId) {
        await tx.user.update({ where: { id: g.userId }, data: activate ? { active: true } : { active: false, sessionVersion: { increment: 1 } } })
      }
      if (learnerIds.length) {
        await tx.learner.updateMany({
          where: { id: { in: learnerIds } },
          data: activate
            ? { status: "ENQUIRY", statusReason: `Reactivated: ${reason}. Confirm consent and current prices before booking.` }
            : { status: "INACTIVE", statusReason: reason },
        })
      }
    })
    await audit({ actor: user, action: activate ? "family.reactivated" : "family.deactivated", entityType: "Guardian", entityId: guardianId, summary: `${activate ? "Reactivated" : "Deactivated"} ${g.firstName} ${g.lastName}'s family records (${learnerIds.length} child record(s)): ${reason}` })
    return ok(activate ? "Family reactivated — confirm consent and prices before booking" : "Family deactivated — records retained", guardianId)
  } catch (e) {
    return fail(e)
  }
}
