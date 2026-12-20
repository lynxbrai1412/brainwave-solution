"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { reserveSeat, seatsTaken, effectiveCapacity } from "@/lib/server/booking"
import { createCheckout, createInvoice } from "@/lib/server/finance"
import { enqueueMessage } from "@/lib/server/outbox"
import { getSettings } from "@/lib/server/settings"
import { ENQUIRY_STATUS_LABEL, SUBJECT_LABEL } from "@/lib/constants"
import { formatDateTime, formatGBP } from "@/lib/format"
import type { EnquiryStatus } from "@/generated/prisma/enums"
import { proposeEnrolment } from "../_shared-c/enrolment"

const TERMINAL: EnquiryStatus[] = ["CLOSED", "CANCELLED", "NO_SHOW"]

type HistoryEntry = { status: string; at: string; by?: string; reason?: string }

async function pushStatus(id: string, status: EnquiryStatus, by: string, reason?: string | null, extra: Record<string, unknown> = {}) {
  const e = await db.enquiry.findUniqueOrThrow({ where: { id } })
  const history = (Array.isArray(e.history) ? (e.history as HistoryEntry[]) : []).concat({ status, at: new Date().toISOString(), by, reason: reason || undefined })
  return db.enquiry.update({ where: { id }, data: { status, statusReason: reason || e.statusReason, history: history as never, ...extra } })
}

function done(message: string): ActionResult {
  revalidatePath("/app/enquiries")
  return { ok: true, message }
}

export async function changeStatusAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("id"))
    const status = z.enum(Object.keys(ENQUIRY_STATUS_LABEL) as [EnquiryStatus, ...EnquiryStatus[]]).parse(fd.get("status"))
    const reason = String(fd.get("reason") ?? "").trim()
    if (TERMINAL.includes(status) && !reason) return fail("A reason is required to close, cancel or record a no-show.")
    await pushStatus(id, status, user.name, reason)
    await audit({ actor: user, action: "enquiry.status", entityType: "Enquiry", entityId: id, summary: `Enquiry moved to ${ENQUIRY_STATUS_LABEL[status]}${reason ? ` — ${reason}` : ""}` })
    return done(`Marked as ${ENQUIRY_STATUS_LABEL[status].toLowerCase()}`)
  } catch (e) {
    return fail(e)
  }
}

const offerSchema = z.object({
  id: z.string().min(1),
  occurrenceId: z.string().min(1, "Choose a session"),
  childFirstName: z.string().trim().min(1, "Child's first name is required").max(60),
  childLastName: z.string().trim().min(1, "Child's last name is required").max(60),
})

/** Offer a £10 trial: hold one seat (24h for staff offers), raise invoice, send checkout link. */
export async function offerTrialAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const parsed = offerSchema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const d = parsed.data
    const enquiry = await db.enquiry.findUniqueOrThrow({ where: { id: d.id } })
    if (enquiry.trialBookingId) {
      const existing = await db.booking.findUnique({ where: { id: enquiry.trialBookingId } })
      if (existing && ["HELD", "CONFIRMED"].includes(existing.status) && (existing.status === "CONFIRMED" || (existing.holdExpiresAt && existing.holdExpiresAt > new Date())))
        return fail("A trial is already held or booked for this enquiry.")
    }
    const [first, ...rest] = enquiry.guardianName.trim().split(/\s+/)

    const { booking, invoice, guardian, occurrence } = await db.$transaction(async (tx) => {
      const guardian =
        (enquiry.guardianId ? await tx.guardian.findUnique({ where: { id: enquiry.guardianId } }) : null) ??
        (await tx.guardian.findFirst({ where: { email: { equals: enquiry.email, mode: "insensitive" } }, orderBy: { createdAt: "asc" } })) ??
        (await tx.guardian.create({
          data: { firstName: first ?? enquiry.guardianName, lastName: rest.join(" ") || d.childLastName, email: enquiry.email.toLowerCase(), phone: enquiry.phone, preferredContact: enquiry.preferredContact },
        }))
      let learnerId = enquiry.learnerId
      if (!learnerId) {
        const learner = await tx.learner.create({
          data: {
            firstName: d.childFirstName, lastName: d.childLastName, yearGroup: enquiry.yearGroup, subjects: enquiry.subjects,
            availability: enquiry.availability, status: "TRIAL", guardians: { create: { guardianId: guardian.id, relationship: "Parent" } },
          },
        })
        learnerId = learner.id
      } else {
        await tx.guardianLearner.upsert({
          where: { guardianId_learnerId: { guardianId: guardian.id, learnerId } },
          create: { guardianId: guardian.id, learnerId, relationship: "Parent" },
          update: {},
        })
      }
      const booking = await reserveSeat(tx, {
        occurrenceId: d.occurrenceId, learnerId, type: "TRIAL", hold: true, holdMinutes: 24 * 60, guardianId: guardian.id,
        idempotencyKey: `enquiry-${enquiry.id}-trial-${d.occurrenceId}`,
      })
      const occurrence = await tx.occurrence.findUniqueOrThrow({ where: { id: d.occurrenceId }, include: { group: true } })
      const invoice = await createInvoice(tx, {
        guardianId: guardian.id,
        lines: [{ description: `Trial session — ${d.childFirstName} (${SUBJECT_LABEL[occurrence.group.subject]}, ${formatDateTime(occurrence.startsAt)})`, unitPence: booking.pricePence, bookingId: booking.id, serviceDate: occurrence.startsAt }],
        dueDays: 1,
        notes: "Trial session. No obligation to continue and no automatic renewal.",
      })
      await tx.enquiry.update({ where: { id: enquiry.id }, data: { guardianId: guardian.id, learnerId, trialBookingId: booking.id, childFirstName: d.childFirstName } })
      return { booking, invoice, guardian, occurrence }
    })

    const payment = await createCheckout({ guardianId: guardian.id, invoiceId: invoice.id, idempotencyKey: `checkout-${invoice.id}` })
    const link = `${process.env.APP_URL ?? "http://localhost:3000"}/checkout/${payment.id}`
    await enqueueMessage({
      template: "trial_offer",
      recipient: guardian.email,
      subject: "Your Study Sprouts trial session",
      body: `We've held a seat for ${d.childFirstName} at ${occurrence.group.name} on ${formatDateTime(occurrence.startsAt)}. The trial costs ${formatGBP(booking.pricePence)} with no obligation to continue. The seat is held until ${formatDateTime(booking.holdExpiresAt!)}. Pay securely here: ${link}`,
      idempotencyKey: `trial-offer-${booking.id}`,
    })
    await pushStatus(enquiry.id, "PAYMENT_PENDING", user.name, `Trial offered: ${occurrence.group.name} ${formatDateTime(occurrence.startsAt)}`)
    await audit({ actor: user, action: "enquiry.trial_offered", entityType: "Enquiry", entityId: enquiry.id, summary: `Trial seat held for ${d.childFirstName} (${occurrence.group.name}, ${formatDateTime(occurrence.startsAt)}); invoice ${invoice.number}` })
    return done("Trial seat held and payment link sent")
  } catch (e) {
    return fail(e)
  }
}

export async function recordTrialOutcomeAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("id"))
    const outcome = z.enum(["ATTENDED", "NO_SHOW", "ASSESSED"]).parse(fd.get("outcome"))
    const note = String(fd.get("note") ?? "").trim()
    if (outcome === "NO_SHOW" && !note) return fail("Please record a reason for the no-show.")
    const e = await db.enquiry.findUniqueOrThrow({ where: { id } })
    if (e.trialBookingId && outcome !== "ASSESSED") {
      await db.attendance.updateMany({
        where: { bookingId: e.trialBookingId, status: "NOT_RECORDED" },
        data: { status: outcome === "ATTENDED" ? "PRESENT" : "ABSENT", reason: note || null, recordedById: user.id },
      })
    }
    await pushStatus(id, outcome, user.name, note)
    await audit({ actor: user, action: "enquiry.trial_outcome", entityType: "Enquiry", entityId: id, summary: `Trial outcome: ${ENQUIRY_STATUS_LABEL[outcome]}${note ? ` — ${note}` : ""}` })
    return done("Trial outcome recorded")
  } catch (e) {
    return fail(e)
  }
}

export async function proposePlacementAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("id"))
    const groupId = String(fd.get("groupId") ?? "")
    if (!groupId) return fail("Choose a group")
    const e = await db.enquiry.findUniqueOrThrow({ where: { id } })
    if (!e.learnerId) return fail("Create the learner (offer a trial) before proposing a placement.")
    await proposeEnrolment({ learnerId: e.learnerId, groupId, note: String(fd.get("note") ?? ""), actor: user })
    await pushStatus(id, "PLACEMENT_PROPOSED", user.name)
    return done("Placement proposed — the family has been invited to review it")
  } catch (e) {
    return fail(e)
  }
}

export async function resolveDuplicateAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("id"))
    const guardianId = String(fd.get("guardianId") ?? "")
    if (guardianId === "none") {
      await db.enquiry.update({ where: { id }, data: { possibleDuplicate: false } })
      await audit({ actor: user, action: "enquiry.not_duplicate", entityType: "Enquiry", entityId: id, summary: "Marked as not a duplicate" })
      return done("Marked as not a duplicate")
    }
    const g = await db.guardian.findUniqueOrThrow({ where: { id: guardianId } })
    await db.enquiry.update({ where: { id }, data: { guardianId: g.id, possibleDuplicate: false } })
    await audit({ actor: user, action: "enquiry.linked_guardian", entityType: "Enquiry", entityId: id, summary: `Linked to existing family ${g.firstName} ${g.lastName} (staff decision; records not merged)` })
    return done(`Linked to ${g.firstName} ${g.lastName}`)
  } catch (e) {
    return fail(e)
  }
}

/** Offer a waitlist seat to one family; never more offers than free seats (REG-05). */
export async function offerWaitlistSeatAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const entryId = String(fd.get("entryId"))
    const occurrenceId = String(fd.get("occurrenceId") ?? "")
    if (!occurrenceId) return fail("Choose a session")
    const s = await getSettings()
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Occurrence" WHERE id = ${occurrenceId} FOR UPDATE`
      const entry = await tx.waitlistEntry.findUniqueOrThrow({ where: { id: entryId }, include: { learner: { include: { guardians: { include: { guardian: true } } } } } })
      if (entry.status !== "WAITING") throw new Error("This family is not currently waiting.")
      const occ = await tx.occurrence.findUniqueOrThrow({ where: { id: occurrenceId }, include: { group: true } })
      const taken = await seatsTaken(occ.id, tx)
      const liveOffers = await tx.waitlistEntry.count({ where: { offeredOccurrenceId: occ.id, status: "OFFERED", offerExpiresAt: { gt: new Date() } } })
      if (taken + liveOffers >= effectiveCapacity(occ.group.capacity)) throw new Error("No free seat to offer — existing bookings and live offers already fill this session.")
      const expires = new Date(Date.now() + s.waitlistOfferHours * 3600_000)
      await tx.waitlistEntry.update({ where: { id: entry.id }, data: { status: "OFFERED", offeredOccurrenceId: occ.id, offerExpiresAt: expires } })
      for (const g of entry.learner.guardians.filter((x) => x.canBook || x.hasAuthority)) {
        await enqueueMessage({
          template: "waitlist_offer",
          recipient: g.guardian.email,
          subject: "A Study Sprouts seat is available",
          body: `A seat is available for ${entry.learner.firstName} in ${occ.group.name} on ${formatDateTime(occ.startsAt)}. The offer is held for you until ${formatDateTime(expires)}. Please reply or contact us through your portal to accept.`,
          idempotencyKey: `waitlist-offer-${entry.id}-${occ.id}`,
        }, tx)
      }
      return { name: entry.learner.firstName, group: occ.group.name }
    })
    await audit({ actor: user, action: "waitlist.offered", entityType: "WaitlistEntry", entityId: entryId, summary: `Seat offered to ${result.name} for ${result.group}` })
    return done(`Seat offered to ${result.name}'s family`)
  } catch (e) {
    return fail(e)
  }
}

export async function updateWaitlistAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const entryId = String(fd.get("entryId"))
    const status = z.enum(["ACCEPTED", "REMOVED", "WAITING"]).parse(fd.get("status"))
    await db.waitlistEntry.update({ where: { id: entryId }, data: { status, ...(status === "WAITING" ? { offeredOccurrenceId: null, offerExpiresAt: null } : {}) } })
    await audit({ actor: user, action: "waitlist.updated", entityType: "WaitlistEntry", entityId: entryId, summary: `Waitlist entry set to ${status.toLowerCase()}` })
    return done("Waitlist updated")
  } catch (e) {
    return fail(e)
  }
}
