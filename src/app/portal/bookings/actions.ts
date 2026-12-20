"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertGuardian } from "@/lib/server/auth"
import { guardianLearnerLink } from "@/lib/server/access"
import { rescheduleBooking } from "@/lib/server/booking"
import { activateEnrolment, cancelBooking } from "@/lib/server/operations"
import { audit } from "@/lib/server/audit"
import { enqueueMessage } from "@/lib/server/outbox"
import { formatDateTime, formatGBP } from "@/lib/format"
import { SUBJECTS, SUBJECT_LABEL } from "@/lib/constants"

async function bookingForGuardian(guardianId: string, bookingId: string) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { occurrence: { include: { group: true } }, learner: true } })
  if (!b) throw new Error("Booking not found")
  const link = await guardianLearnerLink(guardianId, b.learnerId)
  if (!link) throw new Error("Booking not found")
  if (!link.canBook) throw new Error("Your account isn't authorised to change bookings for this child. Please ask the booking parent or message us.")
  return b
}

export async function cancelBookingAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const bookingId = String(fd.get("bookingId") ?? "")
    const reason = String(fd.get("reason") ?? "").trim() || "Cancelled by parent"
    const b = await bookingForGuardian(user.guardianId, bookingId)
    const res = await cancelBooking(b.id, { actor: user, reason, byGuardianId: user.guardianId })
    revalidatePath("/portal/bookings")
    revalidatePath("/portal")
    return {
      ok: true,
      message: res.credited
        ? `Cancelled. ${formatGBP(res.credited)} has been added to your account as credit for a make-up session.`
        : res.inWindow
          ? "Cancelled. The seat has been released."
          : "Cancelled. As this was inside the cancellation window, no credit is due.",
    }
  } catch (e) {
    return fail(e)
  }
}

export async function rescheduleAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const bookingId = String(fd.get("bookingId") ?? "")
    const target = String(fd.get("targetOccurrenceId") ?? "")
    if (!target) return fail("Choose a new session time.")
    const b = await bookingForGuardian(user.guardianId, bookingId)
    if (b.occurrence.startsAt < new Date()) return fail("Past sessions can't be moved.")
    const targetOcc = await db.occurrence.findUnique({ where: { id: target }, include: { group: true } })
    if (!targetOcc || targetOcc.group.subject !== b.occurrence.group.subject || !targetOcc.group.yearGroups.includes(b.learner.yearGroup)) {
      return fail("That session isn't suitable for this booking.")
    }
    const res = await rescheduleBooking(b.id, target)
    await audit({ actor: user, action: "booking.rescheduled", entityType: "Booking", entityId: b.id, summary: `${b.learner.firstName} moved from ${formatDateTime(b.occurrence.startsAt)} to ${formatDateTime(targetOcc.startsAt)} by parent` })
    await enqueueMessage({
      template: "booking_moved",
      recipient: user.email,
      subject: "Your Study Sprouts booking has changed",
      body: `${b.learner.firstName}'s session has moved to ${formatDateTime(targetOcc.startsAt)} (${targetOcc.group.name}).`,
      idempotencyKey: `moved-${res.to.id}`,
    })
    revalidatePath("/portal/bookings")
    return { ok: true, message: `Moved to ${formatDateTime(targetOcc.startsAt)}. Your original seat has been released.` }
  } catch (e) {
    return fail(e)
  }
}

const waitlistSchema = z.object({
  learnerId: z.string().min(1, "Choose a child"),
  subject: z.enum(SUBJECTS as [string, ...string[]], { error: "Choose a subject" }),
  availability: z.string().trim().max(300).optional(),
  contactConsent: z.literal("on", { error: "Please agree that we may contact you about a seat" }),
})

export async function joinWaitlistAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const parsed = waitlistSchema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const d = parsed.data
    const link = await guardianLearnerLink(user.guardianId, d.learnerId)
    if (!link || !link.canBook) return fail("You can't add this child to the waitlist.")
    const learner = await db.learner.findUniqueOrThrow({ where: { id: d.learnerId } })
    const existing = await db.waitlistEntry.findFirst({ where: { learnerId: learner.id, subject: d.subject as never, status: { in: ["WAITING", "OFFERED"] } } })
    if (existing) return fail(`${learner.firstName} is already on the ${SUBJECT_LABEL[d.subject as keyof typeof SUBJECT_LABEL]} waitlist.`)
    await db.waitlistEntry.create({
      data: { learnerId: learner.id, subject: d.subject as never, yearGroup: learner.yearGroup, availability: d.availability || null, contactConsent: true },
    })
    await audit({ actor: user, action: "waitlist.joined", entityType: "Learner", entityId: learner.id, summary: `${learner.firstName} added to ${d.subject} waitlist by parent` })
    revalidatePath("/portal/bookings")
    return { ok: true, message: `${learner.firstName} has been added to the waitlist. We'll offer the next suitable seat — no payment is taken until you accept.` }
  } catch (e) {
    return fail(e)
  }
}

export async function leaveWaitlistAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const id = String(fd.get("entryId") ?? "")
    const entry = await db.waitlistEntry.findUnique({ where: { id } })
    if (!entry || !(await guardianLearnerLink(user.guardianId, entry.learnerId))) return fail("Not found")
    await db.waitlistEntry.update({ where: { id }, data: { status: "REMOVED" } })
    revalidatePath("/portal/bookings")
    return { ok: true, message: "Removed from the waitlist." }
  } catch (e) {
    return fail(e)
  }
}

async function proposalForGuardian(guardianId: string, enrolmentId: string) {
  const e = await db.enrolment.findUnique({ where: { id: enrolmentId }, include: { learner: true, group: true } })
  if (!e) throw new Error("Placement not found")
  const link = await guardianLearnerLink(guardianId, e.learnerId)
  if (!link || !(link.canBook || link.hasAuthority)) throw new Error("Placement not found")
  if (e.status !== "PROPOSED") throw new Error("This placement is no longer awaiting a decision.")
  return e
}

/** Guardian explicitly accepts group, rate, recurrence and terms (REG-04 / UC-02). */
export async function acceptEnrolmentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const enrolmentId = String(fd.get("enrolmentId") ?? "")
    if (fd.get("acceptTerms") !== "on") return fail("Please confirm you accept the terms, schedule and price.")
    const e = await proposalForGuardian(user.guardianId, enrolmentId)
    const terms = await db.policyVersion.findFirst({ where: { type: "TERMS", isCurrent: true }, orderBy: { effectiveAt: "desc" } })
    await db.$transaction(async (tx) => {
      await tx.enrolment.update({
        where: { id: e.id },
        data: { acceptedAt: new Date(), acceptedByGuardianId: user.guardianId, termsVersion: terms?.version ?? null },
      })
      await tx.consent.create({
        data: { guardianId: user.guardianId, learnerId: e.learnerId, type: "TERMS", policyVersionId: terms?.id ?? null, granted: true, method: "PORTAL_ENROLMENT" },
      })
      await audit({ actor: user, action: "enrolment.accepted", entityType: "Enrolment", entityId: e.id, summary: `${user.name} accepted ${e.group.name} for ${e.learner.firstName} at ${formatGBP(e.hourlyRatePence)}/hr (terms v${terms?.version ?? "—"})` }, tx)
    })
    const res = await activateEnrolment(e.id, { actor: user, guardianId: user.guardianId })
    revalidatePath("/portal")
    revalidatePath("/portal/bookings")
    revalidatePath("/portal/payments")
    return {
      ok: true,
      message: `${e.learner.firstName} is enrolled. ${res.booked} session${res.booked === 1 ? "" : "s"} booked${res.invoiceId ? " and an invoice is ready in Payments" : ""}.${res.skipped.length ? ` ${res.skipped.length} session(s) were full and not booked.` : ""}`,
    }
  } catch (e) {
    return fail(e)
  }
}

export async function declineEnrolmentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const e = await proposalForGuardian(user.guardianId, String(fd.get("enrolmentId") ?? ""))
    const reason = String(fd.get("reason") ?? "").trim()
    await db.enrolment.update({ where: { id: e.id }, data: { status: "DECLINED", proposalNote: reason ? `${e.proposalNote ? e.proposalNote + "\n" : ""}Declined: ${reason}` : e.proposalNote } })
    await audit({ actor: user, action: "enrolment.declined", entityType: "Enrolment", entityId: e.id, summary: `${user.name} declined ${e.group.name} for ${e.learner.firstName}${reason ? `: ${reason}` : ""}` })
    revalidatePath("/portal/bookings")
    return { ok: true, message: "Thanks for letting us know. Nothing has been booked or charged." }
  } catch (e) {
    return fail(e)
  }
}
