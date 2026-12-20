"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff, canSeeRestricted } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { cancelBooking } from "@/lib/server/operations"
import { SUBJECTS, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import type { LearnerStatus, Subject, YearGroup } from "@/generated/prisma/enums"
import { learnerInScopeOrThrow } from "../_shared-c/scope"
import { proposeEnrolment } from "../_shared-c/enrolment"

const FAMILY = ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] as const

function ok(message: string, learnerId: string): ActionResult {
  revalidatePath(`/app/learners/${learnerId}`)
  revalidatePath("/app/learners")
  return { ok: true, message }
}
const str = (fd: FormData, k: string) => {
  const v = fd.get(k)
  return typeof v === "string" && v.trim() ? v.trim() : null
}

const learnerSchema = z.object({
  learnerId: z.string().min(1),
  firstName: z.string().trim().min(1, "First name is required").max(60),
  lastName: z.string().trim().min(1, "Last name is required").max(60),
  preferredName: z.string().trim().max(60).optional(),
  dateOfBirth: z.string().optional(),
  yearGroup: z.enum(YEAR_GROUPS as [YearGroup, ...YearGroup[]]),
  school: z.string().trim().max(120).optional(),
  availability: z.string().trim().max(300).optional(),
  learningGoals: z.string().trim().max(1000).optional(),
  phonicsProgramme: z.string().trim().max(120).optional(),
})

export async function updateLearnerAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...FAMILY)
    const p = learnerSchema.safeParse(Object.fromEntries(fd))
    if (!p.success) return fail(p.error.issues[0]!.message)
    const d = p.data
    const before = await learnerInScopeOrThrow(user, d.learnerId)
    const subjects = fd.getAll("subjects").map(String).filter((s): s is Subject => SUBJECTS.includes(s as Subject))
    if (!subjects.length) return fail("Choose at least one subject")
    const dob = d.dateOfBirth ? new Date(d.dateOfBirth) : null
    if (dob && Number.isNaN(dob.getTime())) return fail("Invalid date of birth")
    await db.learner.update({
      where: { id: d.learnerId },
      data: {
        firstName: d.firstName, lastName: d.lastName, preferredName: d.preferredName || null, dateOfBirth: dob,
        yearGroup: d.yearGroup, school: d.school || null, subjects, availability: d.availability || null,
        learningGoals: d.learningGoals || null, phonicsProgramme: d.phonicsProgramme || null,
      },
    })
    const yearChanged = before.yearGroup !== d.yearGroup
    await audit({
      actor: user, action: "learner.updated", entityType: "Learner", entityId: d.learnerId,
      summary: `Learner profile updated${yearChanged ? `; school year ${YEAR_LABEL[before.yearGroup]} → ${YEAR_LABEL[d.yearGroup]} (existing enrolments keep their price snapshot; new band applies only via a new enrolment or rollover)` : ""}`,
      meta: yearChanged ? { yearGroup: { from: before.yearGroup, to: d.yearGroup } } : undefined,
    })
    return ok(yearChanged ? "Saved. Existing bookings keep their original price; propose a new enrolment to apply the new band." : "Learner saved", d.learnerId)
  } catch (e) {
    return fail(e)
  }
}

/** Restricted safety fields (PRV-03): only owner/instructor/safeguarding; values never written to the audit log. */
export async function updateSafetyAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...FAMILY)
    if (!canSeeRestricted(user)) return fail("Not authorised")
    const learnerId = String(fd.get("learnerId"))
    const before = await learnerInScopeOrThrow(user, learnerId)
    const fields = ["emergencyName", "emergencyPhone", "emergencyRelation", "allergies", "medicalNotes", "supportNeeds", "adjustments"] as const
    const data = Object.fromEntries(fields.map((f) => [f, str(fd, f)])) as Record<(typeof fields)[number], string | null>
    if (!data.emergencyName || !data.emergencyPhone) return fail("An emergency contact name and phone number are required for attendance.")
    await db.learner.update({ where: { id: learnerId }, data })
    const changed = fields.filter((f) => (before[f] ?? null) !== data[f])
    await audit({ actor: user, action: "learner.safety_updated", entityType: "Learner", entityId: learnerId, summary: `Restricted safety information updated (${changed.join(", ") || "no changes"})`, restricted: true, meta: { fields: changed } })
    return ok("Safety information saved", learnerId)
  } catch (e) {
    return fail(e)
  }
}

export async function setLearnerStatusAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const learnerId = String(fd.get("learnerId"))
    const status = z.enum(["ENQUIRY", "TRIAL", "ACTIVE", "PAUSED", "WITHDRAWN", "INACTIVE"]).parse(fd.get("status")) as LearnerStatus
    const reason = str(fd, "reason")
    if (!reason) return fail("A reason is required")
    const before = await learnerInScopeOrThrow(user, learnerId)
    await db.learner.update({ where: { id: learnerId }, data: { status, statusReason: reason } })
    await audit({ actor: user, action: "learner.status", entityType: "Learner", entityId: learnerId, summary: `Status ${before.status} → ${status}: ${reason}` })
    return ok(`Status set to ${status.toLowerCase()}`, learnerId)
  } catch (e) {
    return fail(e)
  }
}

export async function addCollectorAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...FAMILY)
    if (!canSeeRestricted(user)) return fail("Not authorised")
    const learnerId = String(fd.get("learnerId"))
    await learnerInScopeOrThrow(user, learnerId)
    const name = str(fd, "name")
    const relationship = str(fd, "relationship")
    if (!name || !relationship) return fail("Name and relationship are required")
    const c = await db.authorisedCollector.create({
      data: { learnerId, name, relationship, phone: str(fd, "phone"), passwordHint: str(fd, "passwordHint"), restrictions: str(fd, "restrictions") },
    })
    await audit({ actor: user, action: "collector.added", entityType: "Learner", entityId: learnerId, summary: `Authorised collector added: ${name} (${relationship})`, restricted: true, meta: { collectorId: c.id } })
    return ok("Authorised collector added", learnerId)
  } catch (e) {
    return fail(e)
  }
}

export async function setCollectorActiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...FAMILY)
    if (!canSeeRestricted(user)) return fail("Not authorised")
    const id = String(fd.get("collectorId"))
    const active = fd.get("active") === "true"
    const c = await db.authorisedCollector.findUniqueOrThrow({ where: { id } })
    await learnerInScopeOrThrow(user, c.learnerId)
    await db.authorisedCollector.update({ where: { id }, data: { active } })
    await audit({ actor: user, action: active ? "collector.reactivated" : "collector.deactivated", entityType: "Learner", entityId: c.learnerId, summary: `${active ? "Reinstated" : "Removed"} authorised collector ${c.name}`, restricted: true })
    return ok(active ? "Collector reinstated" : "Collector removed from the authorised list", c.learnerId)
  } catch (e) {
    return fail(e)
  }
}

export async function proposeEnrolmentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const learnerId = String(fd.get("learnerId"))
    const groupId = str(fd, "groupId")
    if (!groupId) return fail("Choose a group")
    await learnerInScopeOrThrow(user, learnerId).catch(async () => {
      // Instructors may propose a learner into one of their own groups even if not yet taught by them.
      const g = await db.group.findFirst({ where: { id: groupId, tutorId: user.id } })
      if (!g) throw new Error("Learner not found or not in your groups")
    })
    await proposeEnrolment({ learnerId, groupId, note: str(fd, "note"), actor: user })
    return ok("Placement proposed — the family will review and accept in their portal", learnerId)
  } catch (e) {
    return fail(e)
  }
}

/** Pause / withdraw / resume / decline an enrolment. Future bookings are cancelled under policy. */
export async function changeEnrolmentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const enrolmentId = String(fd.get("enrolmentId"))
    const status = z.enum(["PAUSED", "WITHDRAWN", "ACTIVE", "DECLINED"]).parse(fd.get("status"))
    const reason = str(fd, "reason")
    if (!reason) return fail("A reason is required")
    const e = await db.enrolment.findUniqueOrThrow({ where: { id: enrolmentId }, include: { group: true, learner: true } })
    await learnerInScopeOrThrow(user, e.learnerId)
    if (status === "ACTIVE" && e.status !== "PAUSED") return fail("Only paused enrolments can be resumed here. Proposed placements are accepted by the family.")
    if (status === "DECLINED" && e.status !== "PROPOSED") return fail("Only proposed placements can be withdrawn as declined.")
    let cancelled = 0
    let credited = 0
    const problems: string[] = []
    if (status === "PAUSED" || status === "WITHDRAWN") {
      const future = await db.booking.findMany({
        where: { enrolmentId, status: { in: ["CONFIRMED", "HELD"] }, occurrence: { startsAt: { gt: new Date() } } },
      })
      for (const b of future) {
        try {
          const r = await cancelBooking(b.id, { actor: user, reason: `Enrolment ${status.toLowerCase()}: ${reason}` })
          cancelled++
          credited += r.credited
        } catch (err) {
          problems.push((err as Error).message)
        }
      }
    }
    await db.enrolment.update({ where: { id: enrolmentId }, data: { status, ...(status === "WITHDRAWN" ? { endDate: new Date() } : {}) } })
    if (status === "WITHDRAWN") {
      const stillActive = await db.enrolment.count({ where: { learnerId: e.learnerId, status: "ACTIVE" } })
      if (!stillActive) await db.learner.update({ where: { id: e.learnerId }, data: { status: "WITHDRAWN", statusReason: reason } })
    }
    await audit({ actor: user, action: `enrolment.${status.toLowerCase()}`, entityType: "Enrolment", entityId: enrolmentId, summary: `${e.learner.firstName} — ${e.group.name}: ${e.status} → ${status} (${reason}); ${cancelled} future booking(s) cancelled` })
    const msg = status === "ACTIVE" ? "Enrolment resumed — allocate seats from the group page" : `Enrolment ${status.toLowerCase()}; ${cancelled} future booking(s) cancelled${credited ? `, £${(credited / 100).toFixed(2)} credited` : ""}${problems.length ? ` (${problems.length} could not be cancelled)` : ""}`
    return ok(msg, e.learnerId)
  } catch (e) {
    return fail(e)
  }
}

const goalSchema = z.object({
  learnerId: z.string().min(1),
  subject: z.enum(SUBJECTS as [Subject, ...Subject[]]),
  description: z.string().trim().min(3, "Describe the goal").max(500),
  criteria: z.string().trim().max(500).optional(),
  reviewDate: z.string().optional(),
})

export async function addGoalAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const p = goalSchema.safeParse(Object.fromEntries(fd))
    if (!p.success) return fail(p.error.issues[0]!.message)
    await learnerInScopeOrThrow(user, p.data.learnerId)
    const g = await db.learningGoal.create({
      data: { learnerId: p.data.learnerId, subject: p.data.subject, description: p.data.description, criteria: p.data.criteria || null, reviewDate: p.data.reviewDate ? new Date(p.data.reviewDate) : null },
    })
    await audit({ actor: user, action: "goal.created", entityType: "Learner", entityId: p.data.learnerId, summary: `Goal set: ${g.description}` })
    return ok("Goal added", p.data.learnerId)
  } catch (e) {
    return fail(e)
  }
}

/** Revising keeps the prior goal (status REVISED + rationale) and creates a new one (ASM-07). */
export async function reviseGoalAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const goalId = String(fd.get("goalId"))
    const outcome = z.enum(["ACHIEVED", "REVISED"]).parse(fd.get("outcome"))
    const rationale = str(fd, "rationale")
    if (!rationale) return fail(outcome === "ACHIEVED" ? "Describe the evidence that shows the goal is achieved." : "Explain why the goal is changing.")
    const goal = await db.learningGoal.findUniqueOrThrow({ where: { id: goalId } })
    await learnerInScopeOrThrow(user, goal.learnerId)
    await db.$transaction(async (tx) => {
      await tx.learningGoal.update({ where: { id: goalId }, data: { status: outcome, rationale } })
      if (outcome === "REVISED") {
        const description = str(fd, "description")
        if (!description) throw new Error("Enter the revised goal")
        await tx.learningGoal.create({
          data: { learnerId: goal.learnerId, subject: goal.subject, description, criteria: str(fd, "criteria") ?? goal.criteria, reviewDate: str(fd, "reviewDate") ? new Date(String(fd.get("reviewDate"))) : goal.reviewDate },
        })
      }
    })
    await audit({ actor: user, action: `goal.${outcome.toLowerCase()}`, entityType: "Learner", entityId: goal.learnerId, summary: `Goal "${goal.description}" ${outcome.toLowerCase()}: ${rationale}` })
    return ok(outcome === "ACHIEVED" ? "Goal marked achieved" : "Goal revised — previous goal kept in history", goal.learnerId)
  } catch (e) {
    return fail(e)
  }
}
