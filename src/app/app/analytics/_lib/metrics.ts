import "server-only"
import { addDays, addWeeks } from "date-fns"
import { db } from "@/lib/db"
import { MAX_SEATS } from "@/lib/constants"
import { amountDue, isOverdue } from "@/lib/server/finance"
import { getSettings } from "@/lib/server/settings"
import { londonFromISODate, londonWeekRange, toISODateLondon } from "@/lib/time"

export type Ratio = { num: number; den: number }
export const pct = (r: Ratio) => (r.den === 0 ? null : Math.round((r.num / r.den) * 1000) / 10)

/** Reports must be sent within this many hours after the weekly cutoff (Fri 17:00 → Mon 17:00 by default). */
export const REPORT_SEND_GRACE_HOURS = 72

export async function computeAnalytics(weeks: number, now = new Date()) {
  const thisWeek = londonWeekRange(now).start
  const start = addWeeks(thisWeek, -(weeks - 1))
  const weekStarts = Array.from({ length: weeks }, (_, i) => addWeeks(start, i))
  const weekIdx = (d: Date) => Math.min(weeks - 1, Math.max(0, Math.floor((d.getTime() - start.getTime()) / (7 * 86_400_000))))
  const settings = await getSettings()

  const [occurrences, trialBookings, enquiries, reports, invoicesIssued, payments, refunds, credits, openInvoices, enrolmentsAtStart] = await Promise.all([
    db.occurrence.findMany({
      where: { startsAt: { gte: start, lte: now }, status: { not: "CANCELLED" }, group: { isTrialGroup: false } },
      select: {
        id: true, startsAt: true, groupId: true,
        group: { select: { name: true, capacity: true } },
        bookings: { where: { status: { in: ["CONFIRMED", "COMPLETED"] } }, select: { attendance: { select: { status: true } } } },
      },
    }),
    db.booking.findMany({
      where: { type: "TRIAL", occurrence: { startsAt: { gte: start, lte: now } }, attendance: { status: { in: ["PRESENT", "LATE"] } } },
      select: { learnerId: true, learner: { select: { enrolments: { where: { OR: [{ acceptedAt: { not: null } }, { status: { in: ["ACTIVE", "PAUSED"] } }] }, select: { id: true } } } } },
    }),
    db.enquiry.groupBy({ by: ["status"], where: { createdAt: { gte: start, lte: now } }, _count: true }),
    db.weeklyReport.findMany({
      where: { periodStart: { gte: start }, periodEnd: { lt: now }, status: { not: "SUPERSEDED" } },
      select: { learnerId: true, periodStart: true, status: true, sentAt: true, version: true },
    }),
    db.invoice.findMany({ where: { issuedAt: { gte: start, lte: now }, status: { notIn: ["DRAFT", "VOID"] } }, select: { totalPence: true, issuedAt: true } }),
    db.payment.findMany({
      where: { settledAt: { gte: start, lte: now }, status: { in: ["SUCCEEDED", "PART_REFUNDED", "REFUNDED"] }, method: { not: "CREDIT" } },
      select: { amountPence: true, settledAt: true },
    }),
    db.refund.findMany({ where: { createdAt: { gte: start, lte: now }, status: "SUCCEEDED" }, select: { amountPence: true, createdAt: true } }),
    db.credit.findMany({ where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { amountPence: true, usedPence: true } }),
    db.invoice.findMany({ where: { status: { in: ["ISSUED", "PART_PAID"] } }, select: { dueAt: true, status: true, totalPence: true, paidPence: true, creditedPence: true } }),
    db.enrolment.findMany({
      where: { startDate: { lt: start }, status: { in: ["ACTIVE", "PAUSED", "WITHDRAWN"] }, acceptedAt: { not: null, lt: start }, OR: [{ endDate: null }, { endDate: { gte: start } }] },
      select: { learnerId: true, learner: { select: { status: true } } },
    }),
  ])

  // Fill rate & attendance (per week for trend).
  const fillW = weekStarts.map(() => ({ num: 0, den: 0 }))
  const attW = weekStarts.map(() => ({ num: 0, den: 0 }))
  let unrecorded = 0
  const byGroup = new Map<string, { name: string; seats: number; occ: number }>()
  for (const o of occurrences) {
    const w = weekIdx(o.startsAt)
    fillW[w]!.num += o.bookings.length
    fillW[w]!.den += MAX_SEATS
    const g = byGroup.get(o.groupId) ?? { name: o.group.name, seats: 0, occ: 0 }
    g.seats += o.bookings.length
    g.occ += 1
    byGroup.set(o.groupId, g)
    for (const b of o.bookings) {
      const s = b.attendance?.status ?? "NOT_RECORDED"
      if (s === "TUTOR_CANCELLED") continue
      attW[w]!.den += 1
      if (s === "PRESENT" || s === "LATE") attW[w]!.num += 1
      if (s === "NOT_RECORDED") unrecorded += 1
    }
  }
  const sum = (arr: Ratio[]): Ratio => arr.reduce((a, r) => ({ num: a.num + r.num, den: a.den + r.den }), { num: 0, den: 0 })

  // Trial conversion: learners with an attended trial in the period who went on to enrol.
  const trialLearners = new Map<string, boolean>()
  for (const t of trialBookings) trialLearners.set(t.learnerId, (trialLearners.get(t.learnerId) ?? false) || t.learner.enrolments.length > 0)
  const conversion: Ratio = { num: [...trialLearners.values()].filter(Boolean).length, den: trialLearners.size }

  // Report timeliness: latest version per learner-week; holds reported separately.
  const latest = new Map<string, (typeof reports)[number]>()
  for (const r of reports) {
    const k = `${r.learnerId}|${r.periodStart.toISOString()}`
    if ((latest.get(k)?.version ?? 0) < r.version) latest.set(k, r)
  }
  const cutoffIdx = settings.reportCutoffDay === 0 ? 6 : settings.reportCutoffDay - 1 // days after Monday
  let held = 0
  const timeliness: Ratio = { num: 0, den: 0 }
  for (const r of latest.values()) {
    if (r.status === "HELD") { held++; continue }
    const cutoff = londonFromISODate(toISODateLondon(addDays(r.periodStart, cutoffIdx)), settings.reportCutoffTime)
    const deadline = new Date(cutoff.getTime() + REPORT_SEND_GRACE_HOURS * 3_600_000)
    if (deadline > now && !r.sentAt) continue // not yet due
    timeliness.den++
    if (r.sentAt && r.sentAt <= deadline) timeliness.num++
  }

  // Finance.
  const grossInvoiced = invoicesIssued.reduce((a, i) => a + i.totalPence, 0)
  const paymentsIn = payments.reduce((a, p) => a + p.amountPence, 0)
  const refundsOut = refunds.reduce((a, r) => a + r.amountPence, 0)
  const creditsOutstanding = credits.reduce((a, c) => a + Math.max(0, c.amountPence - c.usedPence), 0)
  const aged = { notDue: 0, d0_7: 0, d8_30: 0, d30plus: 0, count: 0 }
  for (const inv of openInvoices) {
    const due = amountDue(inv)
    if (due <= 0) continue
    if (!isOverdue(inv)) { aged.notDue += due; continue }
    aged.count++
    const days = Math.floor((now.getTime() - inv.dueAt!.getTime()) / 86_400_000)
    if (days <= 7) aged.d0_7 += due
    else if (days <= 30) aged.d8_30 += due
    else aged.d30plus += due
  }
  const cashW = weekStarts.map((w) => ({ week: toISODateLondon(w), invoiced: 0, collected: 0 }))
  for (const i of invoicesIssued) cashW[weekIdx(i.issuedAt!)]!.invoiced += i.totalPence
  for (const p of payments) cashW[weekIdx(p.settledAt!)]!.collected += p.amountPence
  for (const r of refunds) cashW[weekIdx(r.createdAt)]!.collected -= r.amountPence

  // Retention: learners enrolled before the period who are still active or paused now.
  const startLearners = new Map<string, string>()
  for (const e of enrolmentsAtStart) startLearners.set(e.learnerId, e.learner.status)
  const retention: Ratio = { num: [...startLearners.values()].filter((s) => s === "ACTIVE" || s === "PAUSED").length, den: startLearners.size }

  return {
    start, end: now, weeks,
    conversion, fill: sum(fillW), attendance: sum(attW), unrecorded, timeliness, held, retention,
    finance: { grossInvoiced, paymentsIn, refundsOut, net: paymentsIn - refundsOut, creditsOutstanding, aged },
    funnel: enquiries.map((e) => ({ status: e.status, count: e._count })),
    trend: weekStarts.map((w, i) => ({ week: toISODateLondon(w), fill: pct(fillW[i]!), attendance: pct(attW[i]!) })),
    cash: cashW.map((c) => ({ ...c, invoiced: c.invoiced / 100, collected: c.collected / 100 })),
    occupancy: [...byGroup.values()]
      .map((g) => ({ group: g.name, avgSeats: Math.round((g.seats / g.occ) * 10) / 10, sessions: g.occ }))
      .sort((a, b) => a.group.localeCompare(b.group)),
  }
}

export type Analytics = Awaited<ReturnType<typeof computeAnalytics>>
