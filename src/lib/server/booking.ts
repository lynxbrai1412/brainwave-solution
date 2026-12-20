import "server-only"
import { db, type Tx } from "@/lib/db"
import { Prisma } from "@/generated/prisma/client"
import type { BookingType } from "@/generated/prisma/enums"
import { MAX_SEATS } from "@/lib/constants"
import { weeklyOccurrences } from "@/lib/time"
import { priceSnapshot } from "./pricing"
import { getSettings } from "./settings"

export class BookingError extends Error {
  constructor(
    public code:
      | "FULL"
      | "NOT_BOOKABLE"
      | "DUPLICATE"
      | "CLASH"
      | "NOT_FOUND"
      | "POLICY"
      | "EXPIRED",
    message: string,
  ) {
    super(message)
  }
}

/** Bookings that occupy a seat right now (SCH-03: trial + regular + make-up + live holds). */
export function activeSeatFilter(now = new Date()): Prisma.BookingWhereInput {
  return {
    OR: [
      { status: { in: ["CONFIRMED", "COMPLETED"] } },
      { status: "HELD", holdExpiresAt: { gt: now } },
    ],
  }
}

export async function seatsTaken(occurrenceId: string, tx?: Tx) {
  return (tx ?? db).booking.count({ where: { occurrenceId, ...activeSeatFilter() } })
}

export function effectiveCapacity(groupCapacity: number) {
  return Math.min(groupCapacity, MAX_SEATS)
}

/**
 * Atomically reserve a seat. Locks the occurrence row (SELECT … FOR UPDATE) so
 * concurrent requests for the last seat serialise: one succeeds, the other gets FULL (T01).
 * A database trigger enforces the same cap as a second line of defence.
 */
export async function reserveSeat(
  tx: Tx,
  opts: {
    occurrenceId: string
    learnerId: string
    type: BookingType
    hold?: boolean // true → HELD with expiry; false → CONFIRMED
    holdMinutes?: number
    guardianId?: string | null
    enrolmentId?: string | null
    idempotencyKey?: string | null
    priceOverride?: { rateCode: string; unitPence: number; pricePence: number; durationMins: number }
  },
) {
  if (opts.idempotencyKey) {
    const existing = await tx.booking.findUnique({ where: { idempotencyKey: opts.idempotencyKey } })
    if (existing) return existing
  }

  await tx.$queryRaw`SELECT id FROM "Occurrence" WHERE id = ${opts.occurrenceId} FOR UPDATE`

  const occ = await tx.occurrence.findUnique({
    where: { id: opts.occurrenceId },
    include: { group: true },
  })
  if (!occ) throw new BookingError("NOT_FOUND", "Session not found.")
  if (occ.status !== "SCHEDULED" || occ.group.status !== "OPEN")
    throw new BookingError("NOT_BOOKABLE", "This session is not open for booking.")
  if (occ.startsAt.getTime() < Date.now())
    throw new BookingError("NOT_BOOKABLE", "This session has already started.")

  const learner = await tx.learner.findUnique({ where: { id: opts.learnerId } })
  if (!learner) throw new BookingError("NOT_FOUND", "Learner not found.")

  const now = new Date()
  // Clean up this learner's lapsed holds on this occurrence so they can rebook.
  await tx.booking.updateMany({
    where: { occurrenceId: occ.id, learnerId: learner.id, status: "HELD", holdExpiresAt: { lte: now } },
    data: { status: "CANCELLED", cancelReason: "Hold expired" },
  })

  const dup = await tx.booking.findFirst({
    where: { occurrenceId: occ.id, learnerId: learner.id, ...activeSeatFilter(now) },
  })
  if (dup) throw new BookingError("DUPLICATE", `${learner.firstName} already has a seat in this session.`)

  // Learner clash: another active booking overlapping in time.
  const clash = await tx.booking.findFirst({
    where: {
      learnerId: learner.id,
      ...activeSeatFilter(now),
      occurrence: { startsAt: { lt: occ.endsAt }, endsAt: { gt: occ.startsAt }, status: { not: "CANCELLED" } },
    },
  })
  if (clash) throw new BookingError("CLASH", `${learner.firstName} is already booked at an overlapping time.`)

  const taken = await tx.booking.count({ where: { occurrenceId: occ.id, ...activeSeatFilter(now) } })
  if (taken >= effectiveCapacity(occ.group.capacity))
    throw new BookingError("FULL", "Sorry — that session is full (maximum four children).")

  const duration = Math.round((occ.endsAt.getTime() - occ.startsAt.getTime()) / 60_000)
  const price =
    opts.priceOverride ??
    (await priceSnapshot({ type: opts.type, yearGroup: learner.yearGroup, durationMins: duration, tx }))

  const holdMinutes = opts.holdMinutes ?? (await getSettings()).trialHoldMinutes
  const booking = await tx.booking.create({
    data: {
      occurrenceId: occ.id,
      learnerId: learner.id,
      enrolmentId: opts.enrolmentId ?? null,
      type: opts.type,
      status: opts.hold ? "HELD" : "CONFIRMED",
      holdExpiresAt: opts.hold ? new Date(now.getTime() + holdMinutes * 60_000) : null,
      rateCode: price.rateCode,
      unitPence: price.unitPence,
      durationMins: price.durationMins,
      pricePence: price.pricePence,
      bookedByGuardianId: opts.guardianId ?? null,
      idempotencyKey: opts.idempotencyKey ?? null,
      attendance: { create: {} },
    },
  })
  return booking
}

/**
 * Confirm a held booking after payment. If the hold expired but a seat is still free,
 * re-reserve; otherwise report failure so the caller refunds (late payment success).
 */
export async function confirmHeldBooking(tx: Tx, bookingId: string): Promise<{ ok: boolean; reason?: string }> {
  const b = await tx.booking.findUnique({ where: { id: bookingId }, include: { occurrence: { include: { group: true } } } })
  if (!b) return { ok: false, reason: "Booking not found" }
  if (b.status === "CONFIRMED" || b.status === "COMPLETED") return { ok: true }
  if (b.status !== "HELD" && b.status !== "CANCELLED") return { ok: false, reason: `Booking is ${b.status}` }

  await tx.$queryRaw`SELECT id FROM "Occurrence" WHERE id = ${b.occurrenceId} FOR UPDATE`
  const now = new Date()
  const stillHeld = b.status === "HELD" && b.holdExpiresAt && b.holdExpiresAt > now
  if (!stillHeld) {
    const taken = await tx.booking.count({
      where: { occurrenceId: b.occurrenceId, id: { not: b.id }, ...activeSeatFilter(now) },
    })
    if (taken >= effectiveCapacity(b.occurrence.group.capacity) || b.occurrence.status !== "SCHEDULED") {
      await tx.booking.update({
        where: { id: b.id },
        data: { status: "CANCELLED", cancelReason: "Payment arrived after hold expired and session is full" },
      })
      return { ok: false, reason: "Seat no longer available" }
    }
  }
  await tx.booking.update({ where: { id: b.id }, data: { status: "CONFIRMED", holdExpiresAt: null } })
  return { ok: true }
}

/** Release expired holds (automation). Returns count released. */
export async function expireHolds() {
  const res = await db.booking.updateMany({
    where: { status: "HELD", holdExpiresAt: { lte: new Date() } },
    data: { status: "CANCELLED", cancelReason: "Hold expired" },
  })
  return res.count
}

/** Is a cancellation inside the policy window (i.e. early enough for credit)? */
export async function isWithinCancellationWindow(startsAt: Date) {
  const s = await getSettings()
  return startsAt.getTime() - Date.now() >= s.cancellationWindowHours * 3600_000
}

/**
 * Reschedule: reserve the destination first, then release the original in the same
 * transaction. If the destination is full the original stays confirmed (T04).
 * The original price snapshot carries across — no duplicate revenue.
 */
export async function rescheduleBooking(bookingId: string, targetOccurrenceId: string) {
  return db.$transaction(async (tx) => {
    const orig = await tx.booking.findUnique({ where: { id: bookingId } })
    if (!orig || orig.status !== "CONFIRMED") throw new BookingError("NOT_BOOKABLE", "Only confirmed bookings can be moved.")
    if (orig.occurrenceId === targetOccurrenceId) throw new BookingError("DUPLICATE", "That is the same session.")
    const target = await tx.occurrence.findUnique({ where: { id: targetOccurrenceId } })
    if (!target) throw new BookingError("NOT_FOUND", "Target session not found.")
    const targetDuration = Math.round((target.endsAt.getTime() - target.startsAt.getTime()) / 60_000)
    const sameDuration = targetDuration === orig.durationMins
    const created = await reserveSeat(tx, {
      occurrenceId: targetOccurrenceId,
      learnerId: orig.learnerId,
      type: orig.type === "TRIAL" ? "TRIAL" : "MAKEUP",
      hold: false,
      enrolmentId: orig.enrolmentId,
      guardianId: orig.bookedByGuardianId,
      priceOverride: sameDuration
        ? { rateCode: orig.rateCode, unitPence: orig.unitPence, pricePence: orig.pricePence, durationMins: orig.durationMins }
        : undefined,
    })
    await tx.booking.update({
      where: { id: orig.id },
      data: { status: "RESCHEDULED", rescheduledToId: created.id },
    })
    // Move invoice line linkage so the paid service follows the child.
    await tx.invoiceLine.updateMany({ where: { bookingId: orig.id }, data: { bookingId: created.id } })
    return { from: orig, to: created, priceDifferencePence: created.pricePence - orig.pricePence }
  })
}

/** Generate weekly occurrences for a group until `until`, skipping closures. Idempotent. */
export async function generateOccurrences(groupId: string, until: Date, from?: Date) {
  const group = await db.group.findUniqueOrThrow({ where: { id: groupId } })
  const start = from && from > group.startDate ? from : group.startDate
  const end = group.endDate && group.endDate < until ? group.endDate : until
  const slots = weeklyOccurrences({
    dayOfWeek: group.dayOfWeek,
    startTime: group.startTime,
    durationMins: group.durationMins,
    from: start,
    until: end,
  })
  const closures = await db.closure.findMany({ where: { endDate: { gte: start }, startDate: { lte: end } } })
  const open = slots.filter(
    (s) => !closures.some((c) => s.startsAt >= c.startDate && s.startsAt <= c.endDate),
  )
  if (!open.length) return 0
  const res = await db.occurrence.createMany({
    data: open.map((s) => ({ groupId, startsAt: s.startsAt, endsAt: s.endsAt })),
    skipDuplicates: true,
  })
  return res.count
}

/**
 * Detect tutor / room overlaps (with a setup buffer) for a proposed recurring slot (SCH-01).
 */
export async function findScheduleConflicts(opts: {
  tutorId: string
  roomId?: string | null
  slots: { startsAt: Date; endsAt: Date }[]
  excludeGroupId?: string
  bufferMins?: number
}) {
  const buffer = (opts.bufferMins ?? 10) * 60_000
  if (!opts.slots.length) return []
  const min = new Date(Math.min(...opts.slots.map((s) => s.startsAt.getTime())) - buffer)
  const max = new Date(Math.max(...opts.slots.map((s) => s.endsAt.getTime())) + buffer)
  const existing = await db.occurrence.findMany({
    where: {
      status: { not: "CANCELLED" },
      startsAt: { lt: max },
      endsAt: { gt: min },
      group: {
        id: opts.excludeGroupId ? { not: opts.excludeGroupId } : undefined,
        OR: [{ tutorId: opts.tutorId }, ...(opts.roomId ? [{ roomId: opts.roomId }] : [])],
      },
    },
    include: { group: { select: { name: true, tutorId: true, roomId: true } } },
  })
  const conflicts: { startsAt: Date; groupName: string; kind: "TUTOR" | "ROOM" }[] = []
  for (const s of opts.slots) {
    for (const e of existing) {
      if (s.startsAt.getTime() < e.endsAt.getTime() + buffer && s.endsAt.getTime() + buffer > e.startsAt.getTime()) {
        conflicts.push({
          startsAt: s.startsAt,
          groupName: e.group.name,
          kind: e.group.tutorId === opts.tutorId ? "TUTOR" : "ROOM",
        })
      }
    }
  }
  return conflicts
}
