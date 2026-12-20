import "server-only"
import { addDays, addHours } from "date-fns"
import { db } from "@/lib/db"
import { SUBJECT_LABEL } from "@/lib/constants"
import { formatDateTime } from "@/lib/format"
import { inLondon } from "@/lib/time"
import { expireHolds, generateOccurrences } from "./booking"
import { draftWeeklyReports } from "./reports"
import { enqueueMessage, processOutbox } from "./outbox"
import { getSettings } from "./settings"
import { isOverdue } from "./finance"
import { audit } from "./audit"

/**
 * Scheduled automations (section 21). Each step is idempotent so replays and overlapping
 * runs are safe. Triggered by /api/cron (secret) or "Run automations" in Settings.
 */
export async function runScheduledJobs() {
  const s = await getSettings()
  const result: Record<string, number> = {}

  // 1. Expire unpaid trial holds → seat released.
  result.holdsExpired = await expireHolds()
  // Abandoned checkouts: void unpaid invoices whose every booking line lapsed as an expired hold,
  // so families who walked away are never chased (UC-01 "permitted follow-up only").
  const abandoned = await db.invoice.findMany({
    where: {
      status: "ISSUED",
      paidPence: 0,
      lines: { some: {}, every: { booking: { status: "CANCELLED", cancelReason: "Hold expired" } } },
    },
    select: { id: true, number: true },
  })
  for (const inv of abandoned) {
    await db.invoice.update({ where: { id: inv.id }, data: { status: "VOID", voidReason: "Checkout abandoned — seat hold expired" } })
    await db.payment.updateMany({ where: { status: { in: ["PENDING", "INITIATED"] }, allocations: { some: { invoiceId: inv.id } } }, data: { status: "FAILED" } })
    await audit({ action: "finance.void", entityType: "Invoice", entityId: inv.id, summary: `Invoice ${inv.number} voided: checkout abandoned`, source: "automation" })
  }
  result.abandonedCheckoutsVoided = abandoned.length
  await db.enquiry.updateMany({
    where: { status: "PAYMENT_PENDING", updatedAt: { lt: addHours(new Date(), -2) } },
    data: { status: "TRIAL_OFFERED" },
  })

  // 2. Waitlist offers that lapsed → pass on to the next eligible family.
  const lapsed = await db.waitlistEntry.updateMany({
    where: { status: "OFFERED", offerExpiresAt: { lt: new Date() } },
    data: { status: "WAITING", offeredOccurrenceId: null, offerExpiresAt: null },
  })
  result.waitlistOffersLapsed = lapsed.count

  // 3. Keep 8 weeks of occurrences generated for open groups.
  const groups = await db.group.findMany({ where: { status: "OPEN" } })
  let generated = 0
  for (const g of groups) generated += await generateOccurrences(g.id, addDays(new Date(), 56), new Date())
  result.occurrencesGenerated = generated

  // 4. Session reminders (configured hours before), to authorised guardians only.
  const soon = await db.booking.findMany({
    where: {
      status: "CONFIRMED",
      occurrence: { status: "SCHEDULED", startsAt: { gt: new Date(), lte: addHours(new Date(), s.reminderHoursBefore) } },
    },
    include: { occurrence: { include: { group: true } }, learner: { include: { guardians: { include: { guardian: true } } } } },
  })
  let reminders = 0
  for (const b of soon) {
    for (const l of b.learner.guardians.filter((g) => g.canBook || g.isPayer)) {
      await enqueueMessage({
        template: "session_reminder",
        recipient: l.guardian.email,
        subject: "Reminder: upcoming Study Sprouts session",
        body: `${b.learner.firstName} has ${SUBJECT_LABEL[b.occurrence.group.subject]} on ${formatDateTime(b.occurrence.startsAt)}.`,
        idempotencyKey: `reminder-${b.id}-${l.guardianId}`,
      })
      reminders++
    }
  }
  result.remindersQueued = reminders

  // 5. Weekly report drafts after the configured cutoff (Friday 17:00 by default).
  const now = new Date()
  const local = inLondon(now)
  const weekday = local.getDay()
  const hhmm = `${String(local.getHours()).padStart(2, "0")}:${String(local.getMinutes()).padStart(2, "0")}`
  // Mon=1..Sun=7 ordering so Saturday/Sunday count as "after Friday's cutoff".
  const dayIdx = weekday === 0 ? 7 : weekday
  const cutoffIdx = s.reportCutoffDay === 0 ? 7 : s.reportCutoffDay
  if (dayIdx > cutoffIdx || (dayIdx === cutoffIdx && hhmm >= s.reportCutoffTime)) {
    result.reportDrafts = await draftWeeklyReports(now)
  } else {
    result.reportDrafts = 0
  }

  // 6. Overdue invoice reminders (no automated exclusion — human review).
  const open = await db.invoice.findMany({ where: { status: { in: ["ISSUED", "PART_PAID"] } }, include: { guardian: true } })
  let overdue = 0
  for (const inv of open.filter(isOverdue)) {
    await enqueueMessage({
      template: "invoice_overdue",
      recipient: inv.guardian.email,
      subject: `Reminder: invoice ${inv.number}`,
      body: `Invoice ${inv.number} is now past its due date. You can pay securely from your parent portal, or contact us if you need help.`,
      idempotencyKey: `overdue-${inv.id}-${inv.dueAt?.toISOString().slice(0, 10)}`,
    })
    overdue++
  }
  result.overdueReminders = overdue

  // 7. Deliver outbox.
  const out = await processOutbox()
  result.messagesSent = out.sent
  result.messagesFailed = out.failed

  await audit({ action: "automation.run", entityType: "System", summary: `Automations run: ${JSON.stringify(result)}`, source: "automation" })
  return result
}
