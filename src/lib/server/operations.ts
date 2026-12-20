import "server-only"
import { db } from "@/lib/db"
import { SUBJECT_LABEL } from "@/lib/constants"
import { formatDateTime, formatGBP } from "@/lib/format"
import { addDays } from "date-fns"
import { BookingError, isWithinCancellationWindow, reserveSeat } from "./booking"
import { createInvoice, grantCredit, payerFor } from "./finance"
import { enqueueMessage } from "./outbox"
import { audit } from "./audit"
import { getSettings } from "./settings"
import type { CurrentUser } from "./auth"

/**
 * Tutor/closure cancellation of an occurrence (SCH-06 / T05): cancel every active seat,
 * grant credit once per paid booking, and notify each family separately.
 */
export async function cancelOccurrence(occurrenceId: string, reason: string, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const occ = await tx.occurrence.findUniqueOrThrow({
      where: { id: occurrenceId },
      include: { group: true, bookings: { include: { learner: true, invoiceLines: { include: { invoice: true } } } } },
    })
    if (occ.status === "DELIVERED") throw new Error("A delivered session cannot be cancelled; record a correction instead.")
    if (occ.status === "CANCELLED") return { affected: 0 }
    await tx.occurrence.update({ where: { id: occ.id }, data: { status: "CANCELLED", cancelReason: reason } })
    const active = occ.bookings.filter((b) => ["HELD", "CONFIRMED"].includes(b.status))
    for (const b of active) {
      await tx.booking.update({ where: { id: b.id }, data: { status: "CANCELLED", cancelReason: `Session cancelled: ${reason}` } })
      await tx.attendance.updateMany({ where: { bookingId: b.id }, data: { status: "TUTOR_CANCELLED", reason } })
      const payer = await payerFor(tx, b.learnerId)
      const paidLine = b.invoiceLines.find((l) => ["PAID", "PART_PAID"].includes(l.invoice.status))
      if (payer && paidLine) {
        await grantCredit(tx, {
          guardianId: payer.id,
          amountPence: paidLine.totalPence,
          reason: `Session cancelled by Study Sprouts (${formatDateTime(occ.startsAt)})`,
          sourceRef: `occ-cancel-${b.id}`,
        })
      }
      if (payer) {
        await enqueueMessage({
          template: "session_cancelled",
          recipient: payer.email,
          subject: "Change to your Study Sprouts session",
          body: `We're sorry — ${b.learner.firstName}'s ${SUBJECT_LABEL[occ.group.subject]} session on ${formatDateTime(occ.startsAt)} has been cancelled (${reason}).${paidLine ? ` ${formatGBP(paidLine.totalPence)} has been added to your account as credit.` : ""} You can request a make-up session from your portal.`,
          idempotencyKey: `occ-cancel-msg-${b.id}`,
        }, tx)
      }
    }
    await audit({ actor, action: "session.cancelled", entityType: "Occurrence", entityId: occ.id, summary: `Cancelled ${occ.group.name} ${formatDateTime(occ.startsAt)} (${reason}); ${active.length} famil${active.length === 1 ? "y" : "ies"} notified` }, tx)
    return { affected: active.length }
  })
}

/**
 * Parent / staff cancels a single booking. Inside the policy window and paid → account
 * credit (make-up entitlement). Late cancellations keep the fee (no re-charge).
 */
export async function cancelBooking(bookingId: string, opts: { actor: CurrentUser; reason: string; byGuardianId?: string }) {
  return db.$transaction(async (tx) => {
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: { occurrence: { include: { group: true } }, learner: true, invoiceLines: { include: { invoice: true } } },
    })
    if (!["HELD", "CONFIRMED"].includes(b.status)) throw new BookingError("NOT_BOOKABLE", "This booking can no longer be cancelled.")
    if (b.occurrence.startsAt < new Date()) throw new BookingError("POLICY", "Past sessions cannot be cancelled.")
    const inWindow = await isWithinCancellationWindow(b.occurrence.startsAt)
    await tx.booking.update({ where: { id: b.id }, data: { status: "CANCELLED", cancelReason: opts.reason } })
    await tx.attendance.updateMany({ where: { bookingId: b.id }, data: { status: inWindow ? "EXCUSED" : "ABSENT", reason: opts.reason } })
    let credited = 0
    const paidLine = b.invoiceLines.find((l) => ["PAID", "PART_PAID"].includes(l.invoice.status))
    const payer = await payerFor(tx, b.learnerId)
    if (inWindow && paidLine && payer) {
      const s = await getSettings()
      await grantCredit(tx, {
        guardianId: payer.id,
        amountPence: paidLine.totalPence,
        reason: `Cancelled in time: ${b.learner.firstName}, ${formatDateTime(b.occurrence.startsAt)}`,
        sourceRef: `booking-cancel-${b.id}`,
        expiresAt: addDays(new Date(), s.makeUpExpiryDays),
      })
      credited = paidLine.totalPence
    }
    await audit({ actor: opts.actor, action: "booking.cancelled", entityType: "Booking", entityId: b.id, summary: `${b.learner.firstName} cancelled from ${b.occurrence.group.name} ${formatDateTime(b.occurrence.startsAt)} — ${inWindow ? "in window" : "late"}${credited ? `, credit ${formatGBP(credited)}` : ""}` }, tx)
    return { inWindow, credited }
  })
}

/**
 * Activate an accepted enrolment: allocate seats for upcoming occurrences (SCH-03 checked
 * per seat) and issue an invoice for the allocated sessions. No surprise recurring charge.
 */
export async function activateEnrolment(enrolmentId: string, opts: { weeksAhead?: number; actor?: CurrentUser | null; guardianId?: string }) {
  const weeks = opts.weeksAhead ?? 4
  return db.$transaction(async (tx) => {
    const e = await tx.enrolment.findUniqueOrThrow({ where: { id: enrolmentId }, include: { group: true, learner: true } })
    if (!["PROPOSED", "ACTIVE"].includes(e.status)) throw new Error("Enrolment is not open")
    const until = addDays(new Date(), weeks * 7)
    const occs = await tx.occurrence.findMany({
      where: { groupId: e.groupId, status: "SCHEDULED", startsAt: { gte: new Date(), lte: until, ...(e.startDate > new Date() ? { gte: e.startDate } : {}) } },
      orderBy: { startsAt: "asc" },
    })
    const booked: { id: string; pricePence: number; startsAt: Date; durationMins: number }[] = []
    const skipped: { startsAt: Date; reason: string }[] = []
    for (const o of occs) {
      const already = await tx.booking.findFirst({ where: { occurrenceId: o.id, learnerId: e.learnerId, status: { in: ["CONFIRMED", "COMPLETED"] } } })
      if (already) continue
      const duration = Math.round((o.endsAt.getTime() - o.startsAt.getTime()) / 60_000)
      try {
        const b = await reserveSeat(tx, {
          occurrenceId: o.id,
          learnerId: e.learnerId,
          type: "REGULAR",
          hold: false,
          enrolmentId: e.id,
          guardianId: opts.guardianId ?? e.acceptedByGuardianId,
          priceOverride: {
            rateCode: e.rateCode,
            unitPence: e.hourlyRatePence,
            durationMins: duration,
            pricePence: Math.round((e.hourlyRatePence * duration) / 60),
          },
        })
        booked.push({ id: b.id, pricePence: b.pricePence, startsAt: o.startsAt, durationMins: duration })
      } catch (err) {
        skipped.push({ startsAt: o.startsAt, reason: (err as Error).message })
      }
    }
    await tx.enrolment.update({ where: { id: e.id }, data: { status: "ACTIVE" } })
    await tx.learner.update({ where: { id: e.learnerId }, data: { status: "ACTIVE" } })
    let invoiceId: string | null = null
    const payer = await payerFor(tx, e.learnerId)
    if (booked.length && payer) {
      const inv = await createInvoice(tx, {
        guardianId: payer.id,
        lines: booked.map((b) => ({
          description: `${e.learner.firstName} — ${e.group.name} (${b.durationMins} min @ ${formatGBP(e.hourlyRatePence)}/hr)`,
          unitPence: e.hourlyRatePence,
          quantity: b.durationMins / 60,
          bookingId: b.id,
          serviceDate: b.startsAt,
        })),
      })
      invoiceId = inv.id
      await enqueueMessage({
        template: "invoice_issued",
        recipient: payer.email,
        subject: `Study Sprouts invoice ${inv.number}`,
        body: `Invoice ${inv.number} for ${formatGBP(inv.totalPence)} covering ${booked.length} session(s) is ready in your portal.`,
        idempotencyKey: `invoice-${inv.id}`,
      }, tx)
    }
    await audit({ actor: opts.actor, action: "enrolment.activated", entityType: "Enrolment", entityId: e.id, summary: `${e.learner.firstName} enrolled in ${e.group.name}: ${booked.length} seat(s) allocated${skipped.length ? `, ${skipped.length} skipped` : ""}`, source: opts.actor ? "web" : "automation" }, tx)
    return { booked: booked.length, skipped, invoiceId }
  })
}
