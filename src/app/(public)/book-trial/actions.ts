"use server"

import { redirect } from "next/navigation"
import { z } from "zod"
import { addDays, addHours } from "date-fns"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import type { Subject, YearGroup } from "@/generated/prisma/enums"
import { activeSeatFilter, BookingError, effectiveCapacity, reserveSeat } from "@/lib/server/booking"
import { createCheckout, createInvoice } from "@/lib/server/finance"
import { currentPrice } from "@/lib/server/pricing"
import { getSettings } from "@/lib/server/settings"
import { enqueueMessage } from "@/lib/server/outbox"
import { audit } from "@/lib/server/audit"

export type TrialSlot = {
  occurrenceId: string
  groupName: string
  subject: Subject
  startsAt: string
  endsAt: string
  durationMins: number
  taken: number
  capacity: number
  isTrialGroup: boolean
}

const yearEnum = z.enum(YEAR_GROUPS as [YearGroup, ...YearGroup[]])
const subjectEnum = z.enum(SUBJECTS as [Subject, ...Subject[]])

/** Eligible trial slots: open trial groups for the year, or matching subject groups with a free seat (REG-02). */
export async function getTrialSlots(year: string, subject: string): Promise<{ slots: TrialSlot[]; priceText: string }> {
  const y = yearEnum.parse(year)
  const s = subjectEnum.parse(subject)
  const now = new Date()
  const occs = await db.occurrence.findMany({
    where: {
      status: "SCHEDULED",
      startsAt: { gt: addHours(now, 2), lt: addDays(now, 42) },
      group: {
        status: "OPEN",
        yearGroups: { has: y },
        OR: [{ isTrialGroup: true }, { subject: s }],
      },
    },
    include: { group: true, _count: { select: { bookings: { where: activeSeatFilter(now) } } } },
    orderBy: { startsAt: "asc" },
    take: 60,
  })
  const slots = occs
    .map((o) => ({
      occurrenceId: o.id,
      groupName: o.group.isTrialGroup ? "Trial session" : o.group.name,
      subject: o.group.subject,
      startsAt: o.startsAt.toISOString(),
      endsAt: o.endsAt.toISOString(),
      durationMins: Math.round((o.endsAt.getTime() - o.startsAt.getTime()) / 60_000),
      taken: o._count.bookings,
      capacity: effectiveCapacity(o.group.capacity),
      isTrialGroup: o.group.isTrialGroup,
    }))
    .filter((o) => o.taken < o.capacity)
    .slice(0, 12)
  const p = await currentPrice("TRIAL")
  return { slots, priceText: `£${(p.amountPence / 100).toFixed(2)}` }
}

const bookingSchema = z.object({
  idempotencyKey: z.string().uuid(),
  occurrenceId: z.string().min(1),
  yearGroup: yearEnum,
  subject: subjectEnum,
  guardianFirstName: z.string().trim().min(1, "Required").max(60),
  guardianLastName: z.string().trim().min(1, "Required").max(60),
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase().trim()),
  phone: z.string().trim().min(7, "Enter a mobile number so we can reach you on the day").max(30),
  childFirstName: z.string().trim().min(1, "Required").max(60),
  childLastName: z.string().trim().min(1, "Required").max(60),
  dateOfBirth: z.string().optional().refine((v) => !v || !Number.isNaN(Date.parse(v)), "Enter a valid date"),
  school: z.string().trim().max(120).optional(),
  emergencyName: z.string().trim().min(1, "An emergency contact is needed before attendance").max(120),
  emergencyPhone: z.string().trim().min(7, "Enter an emergency phone number").max(30),
  emergencyRelation: z.string().trim().max(60).optional(),
  allergies: z.string().trim().max(1000).optional(),
  medicalNotes: z.string().trim().max(1000).optional(),
  termsAccepted: z.literal(true, { error: "Please accept the trial terms" }),
  privacyAccepted: z.literal(true, { error: "Please confirm you have read the privacy notice" }),
  marketing: z.boolean().optional(),
})

export type TrialBookingInput = Omit<z.input<typeof bookingSchema>, "termsAccepted" | "privacyAccepted"> & {
  termsAccepted: boolean
  privacyAccepted: boolean
}

const BOOKING_MESSAGES: Record<string, string> = {
  FULL: "Sorry — that session has just filled up. Please choose another time.",
  NOT_BOOKABLE: "That session is no longer available. Please choose another time.",
  DUPLICATE: "Your child already has a seat in that session.",
  CLASH: "Your child is already booked at an overlapping time.",
  NOT_FOUND: "That session could not be found. Please choose another time.",
}

/**
 * Create guardian / learner / consents / enquiry, hold one seat with expiry, issue the £10
 * invoice, and open the hosted checkout (UC-01). Double-submits reuse the idempotency key.
 */
export async function submitTrialBooking(input: TrialBookingInput): Promise<ActionResult<{ code?: string }>> {
  const parsed = bookingSchema.safeParse(input)
  if (!parsed.success) return fail("Please check the highlighted fields", z.flattenError(parsed.error).fieldErrors)
  const d = parsed.data
  const checkoutKey = `trial-checkout-${d.idempotencyKey}`

  // Duplicate submission: return the existing checkout (no second charge).
  const existingPayment = await db.payment.findUnique({ where: { idempotencyKey: checkoutKey } })
  if (existingPayment) redirect(`/checkout/${existingPayment.id}`)

  let invoiceId: string
  let guardianId: string
  try {
    const result = await db.$transaction(async (tx) => {
      const existingBooking = await tx.booking.findUnique({
        where: { idempotencyKey: d.idempotencyKey },
        include: { invoiceLines: true },
      })
      if (existingBooking?.invoiceLines[0]) {
        const inv = await tx.invoice.findUniqueOrThrow({ where: { id: existingBooking.invoiceLines[0].invoiceId } })
        return { invoiceId: inv.id, guardianId: inv.guardianId, bookingId: existingBooking.id, learnerName: d.childFirstName, occStart: null as Date | null, fresh: false }
      }

      let guardian = await tx.guardian.findFirst({ where: { email: d.email }, orderBy: { createdAt: "asc" } })
      if (!guardian) {
        guardian = await tx.guardian.create({
          data: { firstName: d.guardianFirstName, lastName: d.guardianLastName, email: d.email, phone: d.phone },
        })
      } else if (!guardian.phone) {
        guardian = await tx.guardian.update({ where: { id: guardian.id }, data: { phone: d.phone } })
      }

      // Never auto-merge learners: reuse only an identical child already linked to this guardian.
      const existingLearner = await tx.learner.findFirst({
        where: {
          firstName: { equals: d.childFirstName, mode: "insensitive" },
          lastName: { equals: d.childLastName, mode: "insensitive" },
          yearGroup: d.yearGroup,
          guardians: { some: { guardianId: guardian.id } },
        },
      })
      const learner =
        existingLearner ??
        (await tx.learner.create({
          data: {
            firstName: d.childFirstName,
            lastName: d.childLastName,
            yearGroup: d.yearGroup,
            subjects: [d.subject],
            dateOfBirth: d.dateOfBirth ? new Date(d.dateOfBirth) : null,
            school: d.school || null,
            status: "TRIAL",
            emergencyName: d.emergencyName,
            emergencyPhone: d.emergencyPhone,
            emergencyRelation: d.emergencyRelation || null,
            allergies: d.allergies || null,
            medicalNotes: d.medicalNotes || null,
            guardians: { create: { guardianId: guardian.id, relationship: "Parent" } },
            collectors: {
              create: { name: `${d.guardianFirstName} ${d.guardianLastName}`, relationship: "Parent", phone: d.phone },
            },
          },
        }))

      const [terms, privacy, marketing] = await Promise.all([
        tx.policyVersion.findFirst({ where: { type: "TERMS", isCurrent: true }, orderBy: { effectiveAt: "desc" } }),
        tx.policyVersion.findFirst({ where: { type: "PRIVACY", isCurrent: true }, orderBy: { effectiveAt: "desc" } }),
        tx.policyVersion.findFirst({ where: { type: "MARKETING", isCurrent: true }, orderBy: { effectiveAt: "desc" } }),
      ])
      await tx.consent.createMany({
        data: [
          { guardianId: guardian.id, type: "TERMS", policyVersionId: terms?.id, granted: true, method: "TRIAL_BOOKING" },
          { guardianId: guardian.id, type: "PRIVACY", policyVersionId: privacy?.id, granted: true, method: "TRIAL_BOOKING" },
          { guardianId: guardian.id, type: "MARKETING", policyVersionId: marketing?.id, granted: !!d.marketing, method: "TRIAL_BOOKING" },
        ],
      })

      const settings = await getSettings()
      const booking = await reserveSeat(tx, {
        occurrenceId: d.occurrenceId,
        learnerId: learner.id,
        type: "TRIAL",
        hold: true,
        holdMinutes: settings.trialHoldMinutes,
        guardianId: guardian.id,
        idempotencyKey: d.idempotencyKey,
      })
      const occ = await tx.occurrence.findUniqueOrThrow({ where: { id: d.occurrenceId }, include: { group: true } })

      const priorEnquiry = await tx.enquiry.findFirst({ where: { email: d.email } })
      const now = new Date().toISOString()
      await tx.enquiry.create({
        data: {
          guardianId: guardian.id,
          guardianName: `${d.guardianFirstName} ${d.guardianLastName}`,
          email: d.email,
          phone: d.phone,
          childFirstName: d.childFirstName,
          yearGroup: d.yearGroup,
          subjects: [d.subject],
          source: "Website trial booking",
          status: "PAYMENT_PENDING",
          contactConsent: true,
          marketingConsent: !!d.marketing,
          possibleDuplicate: !!priorEnquiry,
          learnerId: learner.id,
          trialBookingId: booking.id,
          history: [
            { status: "NEW", at: now, note: "Trial booking started on website" },
            { status: "PAYMENT_PENDING", at: now, note: "Seat held pending payment" },
          ],
        },
      })

      const inv = await createInvoice(tx, {
        guardianId: guardian.id,
        dueDays: 0,
        lines: [
          {
            description: `Trial session — ${d.childFirstName} (${YEAR_LABEL[d.yearGroup]} ${SUBJECT_LABEL[d.subject]}), ${booking.durationMins} min`,
            unitPence: booking.pricePence,
            bookingId: booking.id,
            serviceDate: occ.startsAt,
          },
        ],
      })
      return { invoiceId: inv.id, guardianId: guardian.id, bookingId: booking.id, learnerName: learner.firstName, occStart: occ.startsAt, fresh: true }
    })
    invoiceId = result.invoiceId
    guardianId = result.guardianId
    if (result.fresh) {
      await audit({
        action: "trial.held",
        entityType: "Booking",
        entityId: result.bookingId,
        summary: `Trial seat held for ${result.learnerName} pending £10 payment`,
        source: "public",
      })
    }
  } catch (e) {
    if (e instanceof BookingError) {
      return { ok: false, error: BOOKING_MESSAGES[e.code] ?? e.message, fieldErrors: { occurrenceId: [e.code] } }
    }
    return fail(e)
  }

  let paymentId: string
  try {
    const payment = await createCheckout({ guardianId, invoiceId, idempotencyKey: checkoutKey })
    paymentId = payment.id
    const guardian = await db.guardian.findUniqueOrThrow({ where: { id: guardianId } })
    await enqueueMessage({
      template: "trial_checkout",
      recipient: guardian.email,
      subject: "Complete your Study Sprouts trial booking",
      body: "We're holding a seat for your child's trial session. Please complete payment within 15 minutes to confirm it. If you've already paid, you can ignore this message.",
      idempotencyKey: `trial-checkout-msg-${payment.id}`,
    })
  } catch (e) {
    return fail(e)
  }
  redirect(`/checkout/${paymentId}`)
}
