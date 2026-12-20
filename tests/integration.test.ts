import { beforeEach, describe, expect, it } from "vitest"
import { randomUUID } from "node:crypto"
import { db } from "@/lib/db"
import { reserveSeat, rescheduleBooking, seatsTaken, BookingError } from "@/lib/server/booking"
import { createCheckout, createInvoice, processProviderEvent, createRefund, applyCredit, grantCredit, signEvent, verifySignature, type ProviderEvent } from "@/lib/server/finance"
import { cancelOccurrence } from "@/lib/server/operations"
import { draftWeeklyReports, approveAndSendReport } from "@/lib/server/reports"
import type { CurrentUser } from "@/lib/server/auth"
import { resetDb, makeGroup, makeFamily, makeOccurrence } from "./fixtures"

const actorFor = (id: string): CurrentUser => ({ id, email: "o@t.test", name: "Owner", roles: ["OWNER", "INSTRUCTOR"], mfaEnabled: false, guardianId: null, isStaff: true })

beforeEach(async () => {
  await resetDb()
})

function evt(type: ProviderEvent["type"], paymentRef: string, amountPence: number, id = `evt_${randomUUID()}`): ProviderEvent {
  return { id, type, paymentRef, amountPence, currency: "GBP", createdAt: new Date().toISOString() }
}

async function paidTrial(occId: string) {
  const fam = await makeFamily("Y2")
  const booking = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occId, learnerId: fam.learner.id, type: "TRIAL", hold: true, holdMinutes: 15 }))
  const inv = await db.$transaction((tx) => createInvoice(tx, { guardianId: fam.guardian.id, lines: [{ description: "Trial", unitPence: booking.pricePence, bookingId: booking.id }] }))
  const payment = await createCheckout({ guardianId: fam.guardian.id, invoiceId: inv.id, idempotencyKey: randomUUID() })
  return { fam, booking, inv, payment }
}

describe("T01 / SCH-03 — hard cap of four, atomic under concurrency", () => {
  it("only one of two concurrent requests gets the fourth seat", async () => {
    const { occ } = await makeGroup()
    for (let i = 0; i < 3; i++) {
      const f = await makeFamily("Y3")
      await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "REGULAR" }))
    }
    const a = await makeFamily("Y3")
    const b = await makeFamily("Y3")
    const results = await Promise.allSettled([
      db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: a.learner.id, type: "REGULAR" })),
      db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: b.learner.id, type: "REGULAR" })),
    ])
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult
    expect((rejected.reason as BookingError).code).toBe("FULL")
    expect(await seatsTaken(occ.id)).toBe(4)
  })

  it("eight simultaneous bookers on an empty session never exceed four", async () => {
    const { occ } = await makeGroup()
    const fams = await Promise.all(Array.from({ length: 8 }, () => makeFamily("Y1")))
    const results = await Promise.allSettled(
      fams.map((f) => db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "TRIAL", hold: true, holdMinutes: 15 }))),
    )
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4)
    expect(await seatsTaken(occ.id)).toBe(4)
  })

  it("database trigger blocks a fifth seat even if app code is bypassed", async () => {
    const { occ } = await makeGroup()
    for (let i = 0; i < 4; i++) {
      const f = await makeFamily("Y3")
      await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "REGULAR" }))
    }
    const f5 = await makeFamily("Y3")
    await expect(
      db.booking.create({ data: { occurrenceId: occ.id, learnerId: f5.learner.id, type: "REGULAR", status: "CONFIRMED", rateCode: "UPPER_HOURLY", unitPence: 2200, durationMins: 60, pricePence: 2200 } }),
    ).rejects.toThrow(/SEAT_CAP_EXCEEDED/)
  })

  it("expired holds free their seat; duplicates and clashes are rejected", async () => {
    const { occ, group } = await makeGroup()
    const f = await makeFamily("Y3")
    const held = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "TRIAL", hold: true, holdMinutes: 15 }))
    await expect(db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "TRIAL" }))).rejects.toMatchObject({ code: "DUPLICATE" })
    await db.booking.update({ where: { id: held.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } })
    expect(await seatsTaken(occ.id)).toBe(0)
    // overlapping session in another group → clash
    const other = await makeGroup()
    await db.occurrence.update({ where: { id: other.occ.id }, data: { startsAt: occ.startsAt, endsAt: occ.endsAt } })
    await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "REGULAR" }))
    await expect(db.$transaction((tx) => reserveSeat(tx, { occurrenceId: other.occ.id, learnerId: f.learner.id, type: "REGULAR" }))).rejects.toMatchObject({ code: "CLASH" })
    void group
  })

  it("idempotency key returns the same booking on double submit", async () => {
    const { occ } = await makeGroup()
    const f = await makeFamily("Y3")
    const key = randomUUID()
    const one = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "TRIAL", hold: true, idempotencyKey: key }))
    const two = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "TRIAL", hold: true, idempotencyKey: key }))
    expect(two.id).toBe(one.id)
  })
})

describe("T02 / CUR-04 — price snapshot by school year", () => {
  it("Year 4 child pays £22/hr regardless of working level; Year 1 45 min = £13.50; trial £10", async () => {
    const { occ } = await makeGroup()
    const y4 = await makeFamily("Y4")
    const b = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: y4.learner.id, type: "REGULAR" }))
    expect(b.pricePence).toBe(2200)
    expect(b.rateCode).toBe("UPPER_HOURLY")
    const g45 = await makeGroup({ durationMins: 45 })
    const y1 = await makeFamily("Y1")
    const b2 = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: g45.occ.id, learnerId: y1.learner.id, type: "REGULAR" }))
    expect(b2.pricePence).toBe(1350)
    const y6 = await makeFamily("Y6")
    const t = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: g45.occ.id, learnerId: y6.learner.id, type: "TRIAL" }))
    expect(t.pricePence).toBe(1000)
  })

  it("a later rate change does not alter an existing booking snapshot", async () => {
    const { occ } = await makeGroup()
    const f = await makeFamily("Y3")
    const b = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "REGULAR" }))
    await db.priceRule.updateMany({ where: { code: "UPPER_HOURLY" }, data: { effectiveTo: new Date() } })
    await db.priceRule.create({ data: { code: "UPPER_HOURLY", label: "new", amountPence: 2500, effectiveFrom: new Date(Date.now() - 1000) } })
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).pricePence).toBe(2200)
    const f2 = await makeFamily("Y3")
    const b2 = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f2.learner.id, type: "REGULAR" }))
    expect(b2.pricePence).toBe(2500)
  })
})

describe("T03 / FIN-05 — webhook idempotency and ordering", () => {
  it("replayed success ×5 then a late pending event leaves one settled payment", async () => {
    const { occ } = await makeGroup()
    const { payment, inv, booking } = await paidTrial(occ.id)
    const success = evt("payment.succeeded", payment.providerRef!, 1000, "evt_fixed_1")
    const outcomes = []
    for (let i = 0; i < 5; i++) outcomes.push((await processProviderEvent(success)).outcome)
    expect(outcomes).toEqual(["applied", "duplicate", "duplicate", "duplicate", "duplicate"])
    expect((await processProviderEvent(evt("payment.pending", payment.providerRef!, 1000))).outcome).toBe("ignored_stale")
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(p.status).toBe("SUCCEEDED")
    expect((await db.invoice.findUniqueOrThrow({ where: { id: inv.id } })).status).toBe("PAID")
    expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED")
    expect(await db.outboxEvent.count({ where: { template: "receipt" } })).toBe(1)
    expect(await db.paymentAllocation.count({ where: { paymentId: payment.id } })).toBe(1)
  })

  it("rejects amount/currency mismatches and verifies signatures", async () => {
    const { occ } = await makeGroup()
    const { payment } = await paidTrial(occ.id)
    expect((await processProviderEvent(evt("payment.succeeded", payment.providerRef!, 999))).outcome).toBe("amount_mismatch")
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe("PENDING")
    const body = JSON.stringify(evt("payment.succeeded", payment.providerRef!, 1000))
    expect(verifySignature(body, signEvent(body))).toBe(true)
    expect(verifySignature(body, "bad")).toBe(false)
    expect(verifySignature(body + " ", signEvent(body))).toBe(false)
  })

  it("late success after hold expired and session filled → automatic full refund, cap never exceeded", async () => {
    const { occ } = await makeGroup()
    const { payment, booking } = await paidTrial(occ.id)
    await db.booking.update({ where: { id: booking.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } })
    for (let i = 0; i < 4; i++) {
      const f = await makeFamily("Y3")
      await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "REGULAR" }))
    }
    await processProviderEvent(evt("payment.succeeded", payment.providerRef!, 1000))
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(p.status).toBe("REFUNDED")
    expect(p.refundedPence).toBe(1000)
    expect(await seatsTaken(occ.id)).toBe(4)
    expect((await db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CANCELLED")
  })
})

describe("T04 / SCH-05 — reschedule", () => {
  it("moving into a full session keeps the original booking and charges nothing", async () => {
    const { occ, group } = await makeGroup()
    const full = await makeOccurrence(group.id, 24 * 7)
    for (let i = 0; i < 4; i++) {
      const f = await makeFamily("Y3")
      await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: full.id, learnerId: f.learner.id, type: "REGULAR" }))
    }
    const me = await makeFamily("Y3")
    const orig = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: me.learner.id, type: "REGULAR" }))
    await expect(rescheduleBooking(orig.id, full.id)).rejects.toMatchObject({ code: "FULL" })
    expect((await db.booking.findUniqueOrThrow({ where: { id: orig.id } })).status).toBe("CONFIRMED")
    expect(await db.booking.count({ where: { learnerId: me.learner.id } })).toBe(1)
  })

  it("successful move: exactly one live booking, original marked rescheduled, price carried", async () => {
    const { occ, group } = await makeGroup()
    const target = await makeOccurrence(group.id, 24 * 7)
    const me = await makeFamily("Y3")
    const orig = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: me.learner.id, type: "REGULAR" }))
    const r = await rescheduleBooking(orig.id, target.id)
    expect(r.priceDifferencePence).toBe(0)
    const live = await db.booking.findMany({ where: { learnerId: me.learner.id, status: { in: ["CONFIRMED", "HELD"] } } })
    expect(live).toHaveLength(1)
    expect(live[0]!.occurrenceId).toBe(target.id)
    expect((await db.booking.findUniqueOrThrow({ where: { id: orig.id } })).status).toBe("RESCHEDULED")
  })
})

describe("T05 / SCH-06 — tutor cancels a session with four prepaid children", () => {
  it("credits each family once and notifies each separately", async () => {
    const { occ, tutor } = await makeGroup()
    for (let i = 0; i < 4; i++) {
      const f = await makeFamily(i < 2 ? "Y1" : "Y4")
      const b = await db.$transaction((tx) => reserveSeat(tx, { occurrenceId: occ.id, learnerId: f.learner.id, type: "REGULAR" }))
      const inv = await db.$transaction((tx) => createInvoice(tx, { guardianId: f.guardian.id, lines: [{ description: "Session", unitPence: b.pricePence, bookingId: b.id }] }))
      await db.invoice.update({ where: { id: inv.id }, data: { status: "PAID", paidPence: inv.totalPence } })
    }
    const res = await cancelOccurrence(occ.id, "Tutor unwell", actorFor(tutor.id))
    expect(res.affected).toBe(4)
    await cancelOccurrence(occ.id, "Tutor unwell", actorFor(tutor.id)) // replay
    const credits = await db.credit.findMany()
    expect(credits).toHaveLength(4)
    expect(credits.map((c) => c.amountPence).sort()).toEqual([1800, 1800, 2200, 2200])
    expect(await db.outboxEvent.count({ where: { template: "session_cancelled" } })).toBe(4)
    expect(await seatsTaken(occ.id)).toBe(0)
  })
})

describe("FIN-04 — refunds and credits", () => {
  it("refund is capped to the settled amount and idempotent", async () => {
    const { occ } = await makeGroup()
    const { payment } = await paidTrial(occ.id)
    await processProviderEvent(evt("payment.succeeded", payment.providerRef!, 1000))
    await expect(db.$transaction((tx) => createRefund(tx, { paymentId: payment.id, amountPence: 1500, reason: "x", idempotencyKey: "r1" }))).rejects.toThrow(/between/)
    await db.$transaction((tx) => createRefund(tx, { paymentId: payment.id, amountPence: 400, reason: "partial", idempotencyKey: "r2" }))
    await db.$transaction((tx) => createRefund(tx, { paymentId: payment.id, amountPence: 400, reason: "partial", idempotencyKey: "r2" }))
    const p = await db.payment.findUniqueOrThrow({ where: { id: payment.id } })
    expect(p.refundedPence).toBe(400)
    expect(p.status).toBe("PART_REFUNDED")
  })

  it("account credit cannot be spent twice under concurrency", async () => {
    const f = await makeFamily("Y3")
    await db.$transaction((tx) => grantCredit(tx, { guardianId: f.guardian.id, amountPence: 2200, reason: "goodwill", sourceRef: "g1" }))
    const inv1 = await db.$transaction((tx) => createInvoice(tx, { guardianId: f.guardian.id, lines: [{ description: "A", unitPence: 2200 }] }))
    const inv2 = await db.$transaction((tx) => createInvoice(tx, { guardianId: f.guardian.id, lines: [{ description: "B", unitPence: 2200 }] }))
    const r = await Promise.allSettled([
      applyCredit({ guardianId: f.guardian.id, invoiceId: inv1.id }),
      applyCredit({ guardianId: f.guardian.id, invoiceId: inv2.id }),
    ])
    const applied = r.filter((x) => x.status === "fulfilled").map((x) => (x as PromiseFulfilledResult<number>).value)
    expect(applied.reduce((s, v) => s + v, 0)).toBe(2200)
    const c = await db.credit.findFirstOrThrow({ where: { sourceRef: "g1" } })
    expect(c.usedPence).toBe(2200)
  })
})

describe("T07 / COM-02 — reports never fabricate", () => {
  it("attended with no evidence → flagged and says not assessed; unrecorded attendance blocks sending", async () => {
    const { group, tutor } = await makeGroup()
    const pastStart = new Date(Date.now() - 2 * 3600_000)
    const past = await db.occurrence.create({ data: { groupId: group.id, startsAt: pastStart, endsAt: new Date(pastStart.getTime() + 3600_000), status: "DELIVERED" } })
    const f = await makeFamily("Y3")
    await db.booking.create({ data: { occurrenceId: past.id, learnerId: f.learner.id, type: "REGULAR", status: "COMPLETED", rateCode: "UPPER_HOURLY", unitPence: 2200, durationMins: 60, pricePence: 2200, attendance: { create: { status: "PRESENT" } } } })
    await draftWeeklyReports(pastStart)
    const r = await db.weeklyReport.findFirstOrThrow({ where: { learnerId: f.learner.id } })
    expect(r.flags).toContain("MISSING_EVIDENCE")
    expect(r.summary).toMatch(/No skills were formally assessed/)
    expect(r.summary).not.toMatch(/\d+\/\d+/)

    // Second learner with unrecorded attendance on a past, undelivered session
    const p2Start = new Date(Date.now() - 3 * 3600_000)
    const undelivered = await db.occurrence.create({ data: { groupId: group.id, startsAt: p2Start, endsAt: new Date(p2Start.getTime() + 1800_000) } })
    const f2 = await makeFamily("Y3")
    await db.booking.create({ data: { occurrenceId: undelivered.id, learnerId: f2.learner.id, type: "REGULAR", status: "CONFIRMED", rateCode: "UPPER_HOURLY", unitPence: 2200, durationMins: 30, pricePence: 1100, attendance: { create: {} } } })
    await draftWeeklyReports(p2Start)
    const r2 = await db.weeklyReport.findFirstOrThrow({ where: { learnerId: f2.learner.id } })
    expect(r2.flags).toContain("MISSING_ATTENDANCE")
    await expect(approveAndSendReport(r2.id, actorFor(tutor.id))).rejects.toThrow(/attendance/)
  })
})

describe("IAM-03 — audit trail is append-only", () => {
  it("rejects updates and deletes", async () => {
    const e = await db.auditEvent.create({ data: { action: "x", entityType: "T", summary: "s" } })
    await expect(db.auditEvent.update({ where: { id: e.id }, data: { summary: "changed" } })).rejects.toThrow(/immutable/)
    await expect(db.auditEvent.delete({ where: { id: e.id } })).rejects.toThrow(/immutable/)
  })
})
