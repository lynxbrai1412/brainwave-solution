"use server"

import { revalidatePath } from "next/cache"
import { addDays } from "date-fns"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff, hasRole } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { findScheduleConflicts, generateOccurrences, activeSeatFilter } from "@/lib/server/booking"
import { cancelOccurrence } from "@/lib/server/operations"
import { currentPrice, hourlyCodeFor, pricePence } from "@/lib/server/pricing"
import { enqueueMessage } from "@/lib/server/outbox"
import { MAX_SEATS, SUBJECTS, YEAR_GROUPS, YEAR_LABEL, yearBand, BAND_LABEL } from "@/lib/constants"
import { formatGBP } from "@/lib/format"
import { londonFromISODate, weeklyOccurrences } from "@/lib/time"
import { assertGroupAccess, assertOccurrenceAccess } from "./_lib/guards"
import { needsMixedYearApproval, type GroupInput } from "./_lib/schedule"

const groupSchema = z
  .object({
    name: z.string().trim().min(3, "Give the group a clear name").max(80),
    subject: z.enum(SUBJECTS as [string, ...string[]]),
    yearGroups: z.array(z.enum(YEAR_GROUPS as [string, ...string[]])).min(1, "Choose at least one year group"),
    locationId: z.string().min(1, "Choose a location"),
    roomId: z.string().nullable(),
    tutorId: z.string().min(1, "Choose a tutor"),
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM"),
    durationMins: z.number().int().refine((n) => [30, 45, 60, 90].includes(n), "Choose 30, 45, 60 or 90 minutes"),
    capacity: z.number().int().min(1).max(MAX_SEATS, "Groups can never exceed four children"),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date"),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    mixedYearApproved: z.boolean(),
    mixedYearReason: z.string().trim().max(500).nullable(),
    isTrialGroup: z.boolean(),
    notes: z.string().trim().max(1000).nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date must be after the start date" })
    if (!v.isTrialGroup && needsMixedYearApproval(v.yearGroups as GroupInput["yearGroups"])) {
      if (!v.mixedYearApproved) ctx.addIssue({ code: "custom", path: ["mixedYearApproved"], message: "Mixed-year groups need tutor approval" })
      if (!v.mixedYearReason || v.mixedYearReason.length < 5) ctx.addIssue({ code: "custom", path: ["mixedYearReason"], message: "Explain why these year groups are compatible" })
    }
  })

export type GroupPreview = {
  slots: { startsAt: string; endsAt: string }[]
  conflicts: { startsAt: string; groupName: string; kind: "TUTOR" | "ROOM" }[]
  closuresSkipped: { startsAt: string; reason: string }[]
  prices: { band: string; years: string; hourly: number; perSession: number }[]
}

async function computePreview(v: GroupInput, excludeGroupId?: string, from?: Date): Promise<GroupPreview> {
  const start = londonFromISODate(v.startDate)
  const begin = from && from > start ? from : start
  const end8 = addDays(begin, 56)
  const until = v.endDate ? new Date(Math.min(londonFromISODate(v.endDate, "23:59").getTime(), end8.getTime())) : end8
  const all = weeklyOccurrences({ dayOfWeek: v.dayOfWeek, startTime: v.startTime, durationMins: v.durationMins, from: begin, until })
  const closures = await db.closure.findMany({ where: { endDate: { gte: begin }, startDate: { lte: until } } })
  const closuresSkipped: GroupPreview["closuresSkipped"] = []
  const slots = all.filter((s) => {
    const c = closures.find((c) => s.startsAt >= c.startDate && s.startsAt <= c.endDate)
    if (c) closuresSkipped.push({ startsAt: s.startsAt.toISOString(), reason: c.reason })
    return !c
  })
  const conflicts = await findScheduleConflicts({ tutorId: v.tutorId, roomId: v.roomId, slots, excludeGroupId, bufferMins: 10 })
  const bands = new Map<string, string[]>()
  for (const y of v.yearGroups) {
    const b = yearBand(y)
    bands.set(b, [...(bands.get(b) ?? []), YEAR_LABEL[y]])
  }
  const prices: GroupPreview["prices"] = []
  for (const [band, years] of bands) {
    const p = await currentPrice(band === "LOWER" ? "LOWER_HOURLY" : "UPPER_HOURLY")
    prices.push({ band: BAND_LABEL[band as "LOWER" | "UPPER"], years: years.join(", "), hourly: p.amountPence, perSession: pricePence(p.amountPence, v.durationMins) })
  }
  return {
    slots: slots.map((s) => ({ startsAt: s.startsAt.toISOString(), endsAt: s.endsAt.toISOString() })),
    conflicts: conflicts.map((c) => ({ ...c, startsAt: c.startsAt.toISOString() })),
    closuresSkipped,
    prices,
  }
}

function parseGroup(input: unknown): { ok: true; data: GroupInput } | { ok: false; result: ActionResult<never> } {
  const parsed = groupSchema.safeParse(input)
  if (!parsed.success) return { ok: false, result: fail("Check the highlighted fields", z.flattenError(parsed.error).fieldErrors) }
  return { ok: true, data: parsed.data as GroupInput }
}

export async function previewGroupAction(input: GroupInput): Promise<ActionResult<GroupPreview>> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const p = parseGroup(input)
    if (!p.ok) return p.result
    if (!hasRole(user, "OWNER") && p.data.tutorId !== user.id) return fail("Instructors can only create groups they teach.")
    return { ok: true, data: await computePreview(p.data) }
  } catch (e) {
    return fail(e)
  }
}

export async function createGroupAction(input: GroupInput, acknowledgeConflicts: boolean): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const p = parseGroup(input)
    if (!p.ok) return p.result
    const v = p.data
    if (!hasRole(user, "OWNER") && v.tutorId !== user.id) return fail("Instructors can only create groups they teach.")
    const preview = await computePreview(v)
    if (preview.conflicts.some((c) => c.kind === "TUTOR")) return fail("The tutor is already teaching at an overlapping time (including the 10-minute setup buffer). Choose another time.")
    if (preview.conflicts.length && !acknowledgeConflicts) return fail("Room conflicts found — review the preview before committing.")
    if (preview.conflicts.length) return fail("Room is double-booked at this time. Choose another room or time.")
    const group = await db.group.create({
      data: {
        name: v.name,
        subject: v.subject,
        yearGroups: v.yearGroups,
        locationId: v.locationId,
        roomId: v.roomId,
        tutorId: v.tutorId,
        dayOfWeek: v.dayOfWeek,
        startTime: v.startTime,
        durationMins: v.durationMins,
        capacity: Math.min(v.capacity, MAX_SEATS),
        startDate: londonFromISODate(v.startDate),
        endDate: v.endDate ? londonFromISODate(v.endDate, "23:59") : null,
        mixedYearApproved: v.mixedYearApproved,
        mixedYearReason: v.mixedYearReason,
        isTrialGroup: v.isTrialGroup,
        notes: v.notes,
        status: "OPEN",
      },
    })
    const created = await generateOccurrences(group.id, addDays(londonFromISODate(v.startDate), 56))
    await audit({ actor: user, action: "group.created", entityType: "Group", entityId: group.id, summary: `Created group ${group.name} with ${created} session(s)` })
    revalidatePath("/app/groups")
    revalidatePath("/app/calendar")
    return { ok: true, message: `Group created with ${created} sessions`, data: { id: group.id } }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Edit future schedule ─────────────

export type ScheduleChangePreview = {
  regenerate: number
  keptWithBookings: { id: string; startsAt: string; seats: number }[]
  newSlots: GroupPreview
}

const scheduleSchema = z.object({
  name: z.string().trim().min(3).max(80),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM"),
  durationMins: z.number().int().refine((n) => [30, 45, 60, 90].includes(n)),
  capacity: z.number().int().min(1).max(MAX_SEATS),
  roomId: z.string().nullable(),
  tutorId: z.string().min(1),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  notes: z.string().trim().max(1000).nullable(),
})
export type ScheduleInput = z.infer<typeof scheduleSchema>

async function scheduleImpact(groupId: string, v: ScheduleInput) {
  const g = await db.group.findUniqueOrThrow({ where: { id: groupId } })
  const future = await db.occurrence.findMany({
    where: { groupId, status: "SCHEDULED", startsAt: { gt: new Date() } },
    include: { bookings: { where: activeSeatFilter() } },
    orderBy: { startsAt: "asc" },
  })
  const timingChanged = v.dayOfWeek !== g.dayOfWeek || v.startTime !== g.startTime || v.durationMins !== g.durationMins
  const unbooked = timingChanged ? future.filter((o) => o.bookings.length === 0) : []
  const kept = timingChanged ? future.filter((o) => o.bookings.length > 0) : []
  const tomorrow = addDays(new Date(), 0)
  const input: GroupInput = {
    name: v.name, subject: g.subject, yearGroups: g.yearGroups, locationId: g.locationId, roomId: v.roomId, tutorId: v.tutorId,
    dayOfWeek: v.dayOfWeek, startTime: v.startTime, durationMins: v.durationMins, capacity: v.capacity,
    startDate: g.startDate.toISOString().slice(0, 10), endDate: v.endDate, mixedYearApproved: g.mixedYearApproved,
    mixedYearReason: g.mixedYearReason, isTrialGroup: g.isTrialGroup, notes: v.notes,
  }
  const newSlots = timingChanged || v.tutorId !== g.tutorId || v.roomId !== g.roomId
    ? await computePreview(input, g.id, tomorrow)
    : { slots: [], conflicts: [], closuresSkipped: [], prices: [] }
  return { g, timingChanged, unbooked, kept, newSlots }
}

export async function previewScheduleChangeAction(groupId: string, input: ScheduleInput): Promise<ActionResult<ScheduleChangePreview>> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    await assertGroupAccess(user, groupId)
    const v = scheduleSchema.safeParse(input)
    if (!v.success) return fail("Check the highlighted fields", z.flattenError(v.error).fieldErrors)
    const r = await scheduleImpact(groupId, v.data)
    return {
      ok: true,
      data: {
        regenerate: r.unbooked.length,
        keptWithBookings: r.kept.map((o) => ({ id: o.id, startsAt: o.startsAt.toISOString(), seats: o.bookings.length })),
        newSlots: r.newSlots,
      },
    }
  } catch (e) {
    return fail(e)
  }
}

export async function applyScheduleChangeAction(groupId: string, input: ScheduleInput): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    await assertGroupAccess(user, groupId)
    const v = scheduleSchema.safeParse(input)
    if (!v.success) return fail("Check the highlighted fields", z.flattenError(v.error).fieldErrors)
    if (!hasRole(user, "OWNER") && v.data.tutorId !== user.id) return fail("Only the owner can reassign a group to another tutor.")
    const r = await scheduleImpact(groupId, v.data)
    if (r.newSlots.conflicts.length) return fail("The new schedule clashes with another group for this tutor or room.")
    const seatsTaken = await db.booking.groupBy({
      by: ["occurrenceId"],
      where: { occurrence: { groupId, startsAt: { gt: new Date() } }, ...activeSeatFilter() },
      _count: true,
    })
    if (seatsTaken.some((s) => s._count > v.data.capacity)) return fail("Some upcoming sessions already have more children than the new capacity.")
    await db.$transaction(async (tx) => {
      await tx.group.update({
        where: { id: groupId },
        data: {
          name: v.data.name, dayOfWeek: v.data.dayOfWeek, startTime: v.data.startTime, durationMins: v.data.durationMins,
          capacity: v.data.capacity, roomId: v.data.roomId, tutorId: v.data.tutorId, notes: v.data.notes,
          endDate: v.data.endDate ? londonFromISODate(v.data.endDate, "23:59") : null,
        },
      })
      if (r.unbooked.length) {
        // Unbooked future sessions are removed and regenerated on the new pattern.
        await tx.occurrence.deleteMany({ where: { id: { in: r.unbooked.map((o) => o.id) } } })
      }
      if (v.data.endDate) {
        const endAt = londonFromISODate(v.data.endDate, "23:59")
        await tx.occurrence.deleteMany({ where: { groupId, status: "SCHEDULED", startsAt: { gt: endAt }, bookings: { none: {} } } })
      }
    })
    let created = 0
    if (r.timingChanged) created = await generateOccurrences(groupId, addDays(new Date(), 56), new Date())
    await audit({
      actor: user, action: "group.schedule_changed", entityType: "Group", entityId: groupId,
      summary: `Updated ${v.data.name}: ${r.unbooked.length} unbooked session(s) regenerated (${created} created); ${r.kept.length} booked session(s) kept for manual handling`,
    })
    revalidatePath(`/app/groups/${groupId}`)
    return { ok: true, message: r.kept.length ? `Saved. ${r.kept.length} booked session(s) kept on the old time — move or cancel them individually.` : "Group updated" }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Occurrence & group actions ─────────────

export async function cancelOccurrenceAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("occurrenceId") ?? "")
    const reason = String(fd.get("reason") ?? "").trim()
    if (reason.length < 3) return fail("Give a reason families will understand (e.g. tutor illness).")
    const occ = await assertOccurrenceAccess(user, id)
    const res = await cancelOccurrence(id, reason, user)
    revalidatePath(`/app/groups/${occ.groupId}`)
    revalidatePath("/app/calendar")
    return { ok: true, message: `Session cancelled. ${res.affected} famil${res.affected === 1 ? "y" : "ies"} notified individually.` }
  } catch (e) {
    return fail(e)
  }
}

export async function generateMoreAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const groupId = String(fd.get("groupId") ?? "")
    const weeks = Math.min(26, Math.max(1, Number(fd.get("weeks") ?? 8)))
    const g = await assertGroupAccess(user, groupId)
    if (g.status !== "OPEN") return fail("Reopen the group before generating sessions.")
    const last = await db.occurrence.findFirst({ where: { groupId }, orderBy: { startsAt: "desc" } })
    const from = last && last.startsAt > new Date() ? addDays(last.startsAt, 1) : new Date()
    const n = await generateOccurrences(groupId, addDays(from, weeks * 7), from)
    await audit({ actor: user, action: "group.generate", entityType: "Group", entityId: groupId, summary: `Generated ${n} session(s) for ${g.name}` })
    revalidatePath(`/app/groups/${groupId}`)
    return { ok: true, message: n ? `${n} session(s) added (closures skipped)` : "No new sessions — the group's end date or closures prevent more." }
  } catch (e) {
    return fail(e)
  }
}

export async function setGroupStatusAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const groupId = String(fd.get("groupId") ?? "")
    const status = String(fd.get("status") ?? "")
    if (!["OPEN", "CLOSED"].includes(status)) return fail("Invalid status")
    const g = await assertGroupAccess(user, groupId)
    if (status === "CLOSED") {
      const booked = await db.booking.count({ where: { occurrence: { groupId, startsAt: { gt: new Date() } }, ...activeSeatFilter() } })
      if (booked) return fail(`${booked} upcoming seat(s) are booked. Cancel or move those sessions before closing the group.`)
    }
    await db.group.update({ where: { id: groupId }, data: { status: status as "OPEN" | "CLOSED" } })
    await audit({ actor: user, action: `group.${status.toLowerCase()}`, entityType: "Group", entityId: groupId, summary: `${status === "OPEN" ? "Reopened" : "Closed"} ${g.name}` })
    revalidatePath(`/app/groups/${groupId}`)
    return { ok: true, message: status === "OPEN" ? "Group reopened" : "Group closed to new bookings" }
  } catch (e) {
    return fail(e)
  }
}

export async function proposeEnrolmentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const groupId = String(fd.get("groupId") ?? "")
    const learnerId = String(fd.get("learnerId") ?? "")
    const note = String(fd.get("note") ?? "").trim() || null
    const startISO = String(fd.get("startDate") ?? "")
    const g = await assertGroupAccess(user, groupId)
    if (!learnerId) return fail("Choose a learner")
    const learner = await db.learner.findUniqueOrThrow({ where: { id: learnerId }, include: { guardians: { include: { guardian: true } } } })
    if (!g.yearGroups.includes(learner.yearGroup) && !g.mixedYearApproved && !note)
      return fail(`${learner.firstName} is in ${YEAR_LABEL[learner.yearGroup]}, outside this group's years. Add a placement note explaining the exception.`)
    const existing = await db.enrolment.findFirst({ where: { learnerId, groupId, status: { in: ["PROPOSED", "ACTIVE", "PAUSED"] } } })
    if (existing) return fail(`${learner.firstName} already has a ${existing.status.toLowerCase()} placement in this group.`)
    const activeCount = await db.enrolment.count({ where: { groupId, status: "ACTIVE" } })
    if (activeCount >= Math.min(g.capacity, MAX_SEATS)) return fail("This group is full (maximum four children). Offer the waitlist or another group.")
    const code = hourlyCodeFor(learner.yearGroup)
    const price = await currentPrice(code)
    const startDate = /^\d{4}-\d{2}-\d{2}$/.test(startISO) ? londonFromISODate(startISO) : new Date()
    const e = await db.enrolment.create({
      data: { learnerId, groupId, status: "PROPOSED", hourlyRatePence: price.amountPence, rateCode: code, startDate, proposedById: user.id, proposalNote: note },
    })
    for (const link of learner.guardians.filter((l) => l.hasAuthority || l.canBook)) {
      await enqueueMessage({
        template: "placement_proposed",
        recipient: link.guardian.email,
        subject: "A Study Sprouts group placement is ready for you to review",
        body: `We've suggested a place for ${learner.firstName} in ${g.name} at ${formatGBP(price.amountPence)} per hour (${formatGBP(pricePence(price.amountPence, g.durationMins))} per ${g.durationMins}-minute session). Nothing is booked or charged until you accept in your portal.`,
        idempotencyKey: `placement-${e.id}-${link.guardianId}`,
      })
    }
    await audit({ actor: user, action: "enrolment.proposed", entityType: "Enrolment", entityId: e.id, summary: `Proposed ${learner.firstName} for ${g.name} at ${formatGBP(price.amountPence)}/hr` })
    revalidatePath(`/app/groups/${groupId}`)
    return { ok: true, message: "Placement proposed — the family will accept terms in their portal." }
  } catch (e) {
    return fail(e)
  }
}

export async function withdrawProposalAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("enrolmentId") ?? "")
    const e = await db.enrolment.findUniqueOrThrow({ where: { id }, include: { learner: true, group: true } })
    await assertGroupAccess(user, e.groupId)
    if (e.status !== "PROPOSED") return fail("Only proposed placements can be withdrawn here.")
    await db.enrolment.update({ where: { id }, data: { status: "DECLINED" } })
    await audit({ actor: user, action: "enrolment.withdrawn", entityType: "Enrolment", entityId: id, summary: `Withdrew proposal for ${e.learner.firstName} in ${e.group.name}` })
    revalidatePath(`/app/groups/${e.groupId}`)
    return { ok: true, message: "Proposal withdrawn" }
  } catch (e) {
    return fail(e)
  }
}
