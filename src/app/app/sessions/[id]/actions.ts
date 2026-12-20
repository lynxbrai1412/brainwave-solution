"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db, type Tx } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { CHECK_IN_OPENS_MINUTES, checkInOpen } from "@/lib/constants"
import { assertStaff, type CurrentUser } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { BookingError, reserveSeat } from "@/lib/server/booking"
import { createInvoice, payerFor } from "@/lib/server/finance"
import { enqueueMessage } from "@/lib/server/outbox"
import { inLondon, londonDateTime, londonWeekRange } from "@/lib/time"
import { formatDateTime, formatGBP } from "@/lib/format"
import type { AttendanceStatus, MasteryLevel } from "@/generated/prisma/enums"
import { assertOccurrenceAccess } from "@/app/app/groups/_lib/guards"

const path = (id: string) => `/app/sessions/${id}`

async function guard(occurrenceId: string) {
  const user = await assertStaff("OWNER", "INSTRUCTOR")
  const occ = await assertOccurrenceAccess(user, occurrenceId)
  return { user, occ }
}

/**
 * Late correction (LES-03): when evidence or attendance changes after the session was
 * completed, any report for that week is sent back for review as a new version.
 */
async function flagLateCorrection(tx: Tx, learnerId: string, startsAt: Date, actor: CurrentUser) {
  const { start } = londonWeekRange(startsAt)
  const latest = await tx.weeklyReport.findFirst({ where: { learnerId, periodStart: start }, orderBy: { version: "desc" } })
  if (!latest) return
  if (latest.status === "SENT" || latest.status === "APPROVED") {
    await tx.weeklyReport.update({ where: { id: latest.id }, data: { status: "SUPERSEDED" } })
    await tx.weeklyReport.create({
      data: {
        learnerId,
        periodStart: latest.periodStart,
        periodEnd: latest.periodEnd,
        version: latest.version + 1,
        status: "AWAITING_APPROVAL",
        summary: latest.summary,
        strengths: latest.strengths,
        target: latest.target,
        homeActivity: latest.homeActivity,
        attendanceNote: latest.attendanceNote,
        evidenceIds: latest.evidenceIds,
        flags: Array.from(new Set([...latest.flags.filter((f) => f !== "MISSING_ATTENDANCE"), "LATE_CORRECTION"])),
      },
    })
    await audit({ actor, action: "report.late_correction", entityType: "WeeklyReport", entityId: latest.id, summary: `Late correction: report v${latest.version} superseded; v${latest.version + 1} awaiting review` }, tx)
  } else if (!latest.flags.includes("LATE_CORRECTION") && latest.status !== "SUPERSEDED") {
    await tx.weeklyReport.update({ where: { id: latest.id }, data: { flags: [...latest.flags, "LATE_CORRECTION"] } })
  }
}

// ───────────── Attendance ─────────────

const ATT: AttendanceStatus[] = ["PRESENT", "LATE", "ABSENT", "EXCUSED", "NOT_RECORDED"]

export async function setAttendanceAction(input: { occurrenceId: string; bookingId: string; status: AttendanceStatus; reason?: string }): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(input.occurrenceId)
    if (!ATT.includes(input.status)) return fail("Invalid attendance status")
    if (occ.status === "CANCELLED") return fail("This session was cancelled.")
    if (!checkInOpen(occ.startsAt)) return fail(`The register opens ${CHECK_IN_OPENS_MINUTES} minutes before the session starts.`)
    const b = await db.booking.findFirst({ where: { id: input.bookingId, occurrenceId: occ.id }, include: { attendance: true, learner: true } })
    if (!b) return fail("Booking not found")
    const presentish = input.status === "PRESENT" || input.status === "LATE"
    await db.$transaction(async (tx) => {
      await tx.attendance.upsert({
        where: { bookingId: b.id },
        create: { bookingId: b.id, status: input.status, checkInAt: presentish ? new Date() : null, reason: input.reason ?? null, recordedById: user.id },
        update: {
          status: input.status,
          checkInAt: presentish ? b.attendance?.checkInAt ?? new Date() : null,
          ...(presentish ? {} : { checkOutAt: null, collectedByName: null, collectorId: null, collectionVerified: false }),
          reason: input.reason ?? (presentish ? null : b.attendance?.reason ?? null),
          recordedById: user.id,
        },
      })
      if (occ.status === "DELIVERED" && b.attendance?.status !== input.status) {
        await flagLateCorrection(tx, b.learnerId, occ.startsAt, user)
        await audit({ actor: user, action: "attendance.corrected", entityType: "Attendance", entityId: b.id, summary: `${b.learner.firstName}: ${b.attendance?.status ?? "NOT_RECORDED"} → ${input.status} after completion` }, tx)
      }
    })
    revalidatePath(path(occ.id))
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export async function markAllPresentAction(occurrenceId: string): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(occurrenceId)
    if (occ.status !== "SCHEDULED" && occ.status !== "IN_PROGRESS") return fail("Attendance can only be bulk-marked before completion.")
    if (!checkInOpen(occ.startsAt)) return fail(`The register opens ${CHECK_IN_OPENS_MINUTES} minutes before the session starts.`)
    const bookings = await db.booking.findMany({
      where: { occurrenceId, status: { in: ["CONFIRMED", "HELD"] } },
      include: { attendance: true },
    })
    let n = 0
    for (const b of bookings) {
      if (b.attendance && b.attendance.status !== "NOT_RECORDED") continue
      await db.attendance.upsert({
        where: { bookingId: b.id },
        create: { bookingId: b.id, status: "PRESENT", checkInAt: new Date(), recordedById: user.id },
        update: { status: "PRESENT", checkInAt: new Date(), recordedById: user.id },
      })
      n++
    }
    if (occ.status === "SCHEDULED") await db.occurrence.update({ where: { id: occ.id }, data: { status: "IN_PROGRESS" } })
    revalidatePath(path(occ.id))
    return { ok: true, message: n ? `${n} marked present — correct anyone individually` : "Everyone already has attendance recorded" }
  } catch (e) {
    return fail(e)
  }
}

export async function startSessionAction(occurrenceId: string): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(occurrenceId)
    if (occ.status !== "SCHEDULED") return fail("Session is not scheduled.")
    if (!checkInOpen(occ.startsAt)) return fail(`Sessions can be started from ${CHECK_IN_OPENS_MINUTES} minutes before the start time.`)
    await db.occurrence.update({ where: { id: occ.id }, data: { status: "IN_PROGRESS" } })
    await audit({ actor: user, action: "session.started", entityType: "Occurrence", entityId: occ.id, summary: `Started ${occ.group.name} ${formatDateTime(occ.startsAt)}` })
    revalidatePath(path(occ.id))
    return { ok: true, message: "Session started" }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Collection (SAFE-03 / UC-04) ─────────────

export async function recordCollectionAction(input: { occurrenceId: string; bookingId: string; collector: string; note?: string }): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(input.occurrenceId)
    const b = await db.booking.findFirst({ where: { id: input.bookingId, occurrenceId: occ.id }, include: { attendance: true, learner: true } })
    if (!b) return fail("Booking not found")
    if (!b.attendance || !["PRESENT", "LATE"].includes(b.attendance.status)) return fail("Only children marked present can be collected.")
    let name: string | null = null
    let collectorId: string | null = null
    const [kind, id] = input.collector.split(":")
    if (kind === "collector") {
      const c = await db.authorisedCollector.findFirst({ where: { id, learnerId: b.learnerId, active: true } })
      if (!c) return fail("That adult is not on this child's authorised list. Follow the escalation procedure.")
      name = `${c.name} (${c.relationship})`
      collectorId = c.id
    } else if (kind === "guardian") {
      const l = await db.guardianLearner.findFirst({ where: { guardianId: id, learnerId: b.learnerId, canCollect: true, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }, include: { guardian: true } })
      if (!l) return fail("That guardian is not authorised to collect. Follow the escalation procedure.")
      name = `${l.guardian.firstName} ${l.guardian.lastName} (${l.relationship})`
      collectorId = `guardian:${l.guardianId}`
    } else {
      return fail("Choose an authorised adult.")
    }
    await db.attendance.update({
      where: { bookingId: b.id },
      data: { checkOutAt: new Date(), collectedByName: name, collectorId, collectionVerified: true, collectionNote: input.note?.trim() || null },
    })
    await audit({ actor: user, action: "collection.recorded", entityType: "Attendance", entityId: b.id, summary: `${b.learner.firstName} collected by authorised adult`, restricted: true })
    revalidatePath(path(occ.id))
    return { ok: true, message: `${b.learner.firstName} collected by ${name}` }
  } catch (e) {
    return fail(e)
  }
}

export async function undoCollectionAction(input: { occurrenceId: string; bookingId: string }): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(input.occurrenceId)
    const b = await db.booking.findFirst({ where: { id: input.bookingId, occurrenceId: occ.id } })
    if (!b) return fail("Booking not found")
    await db.attendance.update({ where: { bookingId: b.id }, data: { checkOutAt: null, collectedByName: null, collectorId: null, collectionVerified: false } })
    await audit({ actor: user, action: "collection.undone", entityType: "Attendance", entityId: b.id, summary: "Collection record cleared (correction)", restricted: true })
    revalidatePath(path(occ.id))
    return { ok: true, message: "Collection record cleared" }
  } catch (e) {
    return fail(e)
  }
}

/** Unrecognised / unauthorised adult: never released; escalate and record an incident (T09). */
export async function escalateCollectionAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const occurrenceId = String(fd.get("occurrenceId") ?? "")
    const bookingId = String(fd.get("bookingId") ?? "")
    const { user, occ } = await guard(occurrenceId)
    const b = await db.booking.findFirst({ where: { id: bookingId, occurrenceId: occ.id }, include: { learner: true } })
    if (!b) return fail("Booking not found")
    const who = String(fd.get("who") ?? "").trim()
    const description = String(fd.get("description") ?? "").trim()
    const actions = String(fd.get("actions") ?? "").trim()
    if (description.length < 10) return fail("Record factual observations (what happened, who arrived, what they said).")
    await db.$transaction(async (tx) => {
      const inc = await tx.incident.create({
        data: {
          learnerId: b.learnerId,
          occurrenceId: occ.id,
          category: "COLLECTION",
          occurredAt: new Date(),
          description: `${who ? `Adult presenting for collection: ${who}. ` : ""}${description}`,
          actionsTaken: actions || "Child not released. Authorised guardian contacted per written procedure.",
          escalation: "Collection escalation — manual safeguarding procedure",
          status: "ACTION_REQUIRED",
          reportedById: user.id,
        },
      })
      await tx.attendance.update({
        where: { bookingId: b.id },
        data: { collectionNote: "Collection escalated — child NOT released to unverified adult", collectionVerified: false },
      })
      await audit({ actor: user, action: "incident.created", entityType: "Incident", entityId: inc.id, summary: "Collection escalation recorded", restricted: true }, tx)
    })
    revalidatePath(path(occ.id))
    return { ok: true, message: "Escalation recorded. Keep the child supervised and follow the procedure." }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Plan, objectives, notes ─────────────

export async function saveObjectivesAction(occurrenceId: string, codes: string[]): Promise<ActionResult> {
  try {
    const { occ } = await guard(occurrenceId)
    const valid = await db.objective.findMany({ where: { code: { in: codes } }, select: { code: true } })
    await db.occurrence.update({ where: { id: occ.id }, data: { objectiveCodes: valid.map((v) => v.code) } })
    revalidatePath(path(occ.id))
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

const sectionSchema = z.array(z.object({ key: z.string(), title: z.string().max(120), minutes: z.number().int().min(0).max(120), notes: z.string().max(2000).optional().default("") })).max(20)

export async function savePlanAction(occurrenceId: string, sections: unknown): Promise<ActionResult> {
  try {
    const { occ } = await guard(occurrenceId)
    const parsed = sectionSchema.safeParse(sections)
    if (!parsed.success) return fail("Plan sections are invalid")
    await db.occurrence.update({ where: { id: occ.id }, data: { plan: parsed.data } })
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

export async function applyTemplateAction(occurrenceId: string, templateId: string): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(occurrenceId)
    const t = await db.lessonTemplate.findUnique({ where: { id: templateId } })
    if (!t || t.status === "RETIRED") return fail("Template not available")
    const codes = Array.from(new Set([...occ.objectiveCodes, ...t.objectiveCodes]))
    await db.occurrence.update({ where: { id: occ.id }, data: { plan: t.sections ?? [], objectiveCodes: codes } })
    await audit({ actor: user, action: "session.template_applied", entityType: "Occurrence", entityId: occ.id, summary: `Applied template "${t.title}"` })
    revalidatePath(path(occ.id))
    return { ok: true, message: `Applied "${t.title}"` }
  } catch (e) {
    return fail(e)
  }
}

export async function saveTutorNotesAction(occurrenceId: string, notes: string): Promise<ActionResult> {
  try {
    const { occ } = await guard(occurrenceId)
    await db.occurrence.update({ where: { id: occ.id }, data: { tutorNotes: notes.slice(0, 5000) } })
    return { ok: true }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Evidence (LES-02, ASM-04) ─────────────

const evidenceSchema = z
  .object({
    occurrenceId: z.string(),
    learnerId: z.string(),
    evidenceId: z.string().nullable(),
    objectiveId: z.string().nullable(),
    level: z.enum(["NOT_ASSESSED", "EMERGING", "DEVELOPING", "SECURE", "EXTENDING"]),
    independence: z.enum(["INDEPENDENT", "PROMPTED", "SUPPORTED"]).nullable(),
    confidence: z.number().int().min(1).max(5).nullable(),
    scoreNum: z.number().int().min(0).nullable(),
    scoreDen: z.number().int().min(1).nullable(),
    workbookPages: z.string().max(120).nullable(),
    observation: z.string().max(2000).nullable(),
    misconceptions: z.string().max(1000).nullable(),
    homework: z.string().max(1000).nullable(),
    nextAction: z.string().max(1000).nullable(),
  })
  .superRefine((v, ctx) => {
    if ((v.scoreNum == null) !== (v.scoreDen == null)) ctx.addIssue({ code: "custom", path: ["scoreDen"], message: "Enter both marks and out-of, or neither" })
    if (v.scoreNum != null && v.scoreDen != null && v.scoreNum > v.scoreDen) ctx.addIssue({ code: "custom", path: ["scoreNum"], message: "Marks cannot exceed the total" })
  })
export type EvidenceInput = z.infer<typeof evidenceSchema>

export async function saveEvidenceAction(input: EvidenceInput): Promise<ActionResult<{ id: string; savedAt: string }>> {
  try {
    const parsed = evidenceSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the evidence fields", z.flattenError(parsed.error).fieldErrors)
    const v = parsed.data
    const { user, occ } = await guard(v.occurrenceId)
    if (occ.status === "CANCELLED") return fail("This session was cancelled.")
    const booking = await db.booking.findFirst({ where: { occurrenceId: occ.id, learnerId: v.learnerId, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } } })
    if (!booking) return fail("This learner is not booked into the session.")
    const data = {
      objectiveId: v.objectiveId,
      level: v.level as MasteryLevel,
      independence: v.independence,
      confidence: v.confidence,
      scoreNum: v.scoreNum,
      scoreDen: v.scoreDen,
      workbookPages: v.workbookPages?.trim() || null,
      observation: v.observation?.trim() || null,
      misconceptions: v.misconceptions?.trim() || null,
      homework: v.homework?.trim() || null,
      nextAction: v.nextAction?.trim() || null,
      recordedById: user.id,
    }
    const saved = await db.$transaction(async (tx) => {
      const existing = v.evidenceId
        ? await tx.evidence.findFirst({ where: { id: v.evidenceId, occurrenceId: occ.id, learnerId: v.learnerId, supersededById: null } })
        : await tx.evidence.findFirst({ where: { occurrenceId: occ.id, learnerId: v.learnerId, objectiveId: v.objectiveId, supersededById: null } })
      if (occ.status === "DELIVERED") {
        // After completion: never overwrite — create a new version and supersede the old (edit history).
        const created = await tx.evidence.create({ data: { ...data, occurrenceId: occ.id, learnerId: v.learnerId } })
        if (existing) await tx.evidence.update({ where: { id: existing.id }, data: { supersededById: created.id } })
        if (v.objectiveId && v.level !== "NOT_ASSESSED") {
          await tx.learnerObjective.upsert({
            where: { learnerId_objectiveId: { learnerId: v.learnerId, objectiveId: v.objectiveId } },
            create: { learnerId: v.learnerId, objectiveId: v.objectiveId, level: v.level as MasteryLevel, taught: true, lastEvidenceAt: occ.endsAt },
            update: { level: v.level as MasteryLevel, taught: true, lastEvidenceAt: occ.endsAt },
          })
        }
        await flagLateCorrection(tx, v.learnerId, occ.startsAt, user)
        await audit({ actor: user, action: "evidence.corrected", entityType: "Evidence", entityId: created.id, summary: "Evidence corrected after session completion" }, tx)
        return created
      }
      if (existing) return tx.evidence.update({ where: { id: existing.id }, data })
      return tx.evidence.create({ data: { ...data, occurrenceId: occ.id, learnerId: v.learnerId } })
    })
    return { ok: true, data: { id: saved.id, savedAt: saved.updatedAt.toISOString() } }
  } catch (e) {
    return fail(e)
  }
}

export async function removeEvidenceAction(occurrenceId: string, evidenceId: string): Promise<ActionResult> {
  try {
    const { occ } = await guard(occurrenceId)
    if (occ.status === "DELIVERED") return fail("Completed evidence can't be deleted — record a correction instead.")
    const e = await db.evidence.findFirst({ where: { id: evidenceId, occurrenceId: occ.id } })
    if (!e) return fail("Not found")
    await db.evidence.delete({ where: { id: e.id } })
    revalidatePath(path(occ.id))
    return { ok: true, message: "Evidence entry removed" }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Completion (LES-03) ─────────────

export async function completeSessionAction(occurrenceId: string, exceptions: Record<string, string>): Promise<ActionResult> {
  try {
    const { user, occ } = await guard(occurrenceId)
    if (occ.status === "DELIVERED") return fail("This session is already complete.")
    if (occ.status === "CANCELLED") return fail("This session was cancelled.")
    if (occ.startsAt > new Date()) return fail("You can only complete a session once it has started.")
    const bookings = await db.booking.findMany({
      where: { occurrenceId, status: { in: ["HELD", "CONFIRMED", "COMPLETED"] } },
      include: { attendance: true, learner: true },
    })
    const missing = bookings.filter((b) => (!b.attendance || b.attendance.status === "NOT_RECORDED") && !exceptions[b.id]?.trim())
    if (missing.length) return fail(`Record attendance (or an exception reason) for: ${missing.map((m) => m.learner.firstName).join(", ")}`)
    await db.$transaction(async (tx) => {
      for (const b of bookings) {
        const exception = exceptions[b.id]?.trim()
        if ((!b.attendance || b.attendance.status === "NOT_RECORDED") && exception) {
          await tx.attendance.upsert({
            where: { bookingId: b.id },
            create: { bookingId: b.id, status: "ABSENT", reason: `Exception: ${exception}`, recordedById: user.id },
            update: { status: "ABSENT", reason: `Exception: ${exception}`, recordedById: user.id },
          })
        }
        if (b.status !== "COMPLETED") await tx.booking.update({ where: { id: b.id }, data: { status: "COMPLETED", holdExpiresAt: null } })
      }
      const evidence = await tx.evidence.findMany({ where: { occurrenceId, supersededById: null, objectiveId: { not: null } } })
      for (const e of evidence) {
        const assessed = e.level !== "NOT_ASSESSED"
        await tx.learnerObjective.upsert({
          where: { learnerId_objectiveId: { learnerId: e.learnerId, objectiveId: e.objectiveId! } },
          create: { learnerId: e.learnerId, objectiveId: e.objectiveId!, level: e.level, taught: true, lastEvidenceAt: assessed ? occ.endsAt : null },
          update: assessed ? { level: e.level, taught: true, lastEvidenceAt: occ.endsAt } : { taught: true },
        })
      }
      await tx.occurrence.update({ where: { id: occ.id }, data: { status: "DELIVERED", completedAt: new Date(), completedBy: user.id } })
      await audit({ actor: user, action: "session.completed", entityType: "Occurrence", entityId: occ.id, summary: `Completed ${occ.group.name} ${formatDateTime(occ.startsAt)}: ${bookings.length} learner(s), ${evidence.length} evidence record(s)` }, tx)
    })
    revalidatePath(path(occ.id))
    revalidatePath("/app")
    return { ok: true, message: "Session completed. Evidence will feed this week's report drafts." }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Add a learner (make-up / trial) ─────────────

export async function addLearnerAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const occurrenceId = String(fd.get("occurrenceId") ?? "")
    const { user, occ } = await guard(occurrenceId)
    const learnerId = String(fd.get("learnerId") ?? "")
    const type = String(fd.get("type") ?? "MAKEUP") === "TRIAL" ? "TRIAL" : "MAKEUP"
    const charge = fd.get("charge") === "on"
    const reason = String(fd.get("reason") ?? "").trim()
    if (!learnerId) return fail("Choose a learner")
    if (!charge && type === "MAKEUP" && reason.length < 3) return fail("Explain why this make-up is free (e.g. credit from a cancelled session).")
    const result = await db.$transaction(async (tx) => {
      const booking = await reserveSeat(tx, { occurrenceId: occ.id, learnerId, type, hold: false })
      let invoiceNumber: string | null = null
      if (charge) {
        const payer = await payerFor(tx, learnerId)
        if (!payer) throw new Error("No payer is set up for this learner — add a paying guardian first or untick 'Charge'.")
        const learner = await tx.learner.findUniqueOrThrow({ where: { id: learnerId } })
        const inv = await createInvoice(tx, {
          guardianId: payer.id,
          lines: [{
            description: `${learner.firstName} — ${type === "TRIAL" ? "Trial session" : "Make-up session"}: ${occ.group.name}`,
            unitPence: booking.pricePence,
            quantity: 1,
            bookingId: booking.id,
            serviceDate: occ.startsAt,
          }],
        })
        invoiceNumber = inv.number
        await enqueueMessage({
          template: "invoice_issued",
          recipient: payer.email,
          subject: `Study Sprouts invoice ${inv.number}`,
          body: `Invoice ${inv.number} for ${formatGBP(inv.totalPence)} is ready in your portal.`,
          idempotencyKey: `invoice-${inv.id}`,
        }, tx)
      }
      await audit({ actor: user, action: "booking.added_by_staff", entityType: "Booking", entityId: booking.id, summary: `${type === "TRIAL" ? "Trial" : "Make-up"} seat added to ${occ.group.name} ${formatDateTime(occ.startsAt)}${charge ? ` (invoiced ${formatGBP(booking.pricePence)})` : ` (no charge: ${reason})`}` }, tx)
      return { invoiceNumber }
    })
    revalidatePath(path(occ.id))
    return { ok: true, message: result.invoiceNumber ? `Seat booked; invoice ${result.invoiceNumber} issued` : "Seat booked" }
  } catch (e) {
    if (e instanceof BookingError) return fail(e.message)
    return fail(e)
  }
}

// ───────────── Incident (SAFE-04) ─────────────

export async function raiseIncidentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const occurrenceId = String(fd.get("occurrenceId") ?? "")
    const { user, occ } = await guard(occurrenceId)
    const schema = z.object({
      learnerId: z.string().optional(),
      category: z.enum(["CONCERN", "COLLECTION", "ACCIDENT", "BEHAVIOUR", "MEDICAL", "OTHER"]),
      occurredAt: z.string().min(1),
      description: z.string().trim().min(10, "Record factual observations (at least a sentence)"),
      witnesses: z.string().trim().max(500).optional(),
      actionsTaken: z.string().trim().max(2000).optional(),
    })
    const p = schema.safeParse(Object.fromEntries(fd))
    if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the incident form")
    const d = p.data
    const l = inLondon(occ.startsAt)
    const when = /^\d{2}:\d{2}$/.test(d.occurredAt) ? londonDateTime(l.getFullYear(), l.getMonth(), l.getDate(), d.occurredAt) : new Date()
    if (d.learnerId) {
      const ok = await db.booking.findFirst({ where: { occurrenceId: occ.id, learnerId: d.learnerId } })
      if (!ok) return fail("That learner is not in this session.")
    }
    const inc = await db.incident.create({
      data: {
        learnerId: d.learnerId || null,
        occurrenceId: occ.id,
        category: d.category,
        occurredAt: when,
        description: d.description,
        witnesses: d.witnesses || null,
        actionsTaken: d.actionsTaken || null,
        status: d.category === "CONCERN" ? "ACTION_REQUIRED" : "OPEN",
        reportedById: user.id,
      },
    })
    await audit({ actor: user, action: "incident.created", entityType: "Incident", entityId: inc.id, summary: `${d.category.toLowerCase()} incident recorded from session workspace`, restricted: true })
    revalidatePath(path(occ.id))
    return { ok: true, message: "Incident recorded in the restricted safeguarding log." }
  } catch (e) {
    return fail(e)
  }
}
