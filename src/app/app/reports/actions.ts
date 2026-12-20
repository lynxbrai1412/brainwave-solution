"use server"

import { revalidatePath } from "next/cache"
import { addDays } from "date-fns"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { approveAndSendReport, draftWeeklyReports } from "@/lib/server/reports"
import { replayOutbox } from "@/lib/server/outbox"
import { hasMissingAttendance } from "./_lib"

const TEACH = ["OWNER", "INSTRUCTOR"] as const

export async function generateDraftsAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...TEACH)
    const which = String(fd.get("week") ?? "this")
    const date = which === "last" ? addDays(new Date(), -7) : new Date()
    const n = await draftWeeklyReports(date)
    await audit({ actor: user, action: "report.drafts_generated", entityType: "WeeklyReport", summary: `Generated ${n} weekly report draft(s) for ${which} week` })
    revalidatePath("/app/reports")
    return { ok: true, message: n ? `${n} draft${n === 1 ? "" : "s"} created` : "No new drafts — reports for that week already exist or no sessions were booked" }
  } catch (e) {
    return fail(e)
  }
}

const editSchema = z.object({
  id: z.string(),
  summary: z.string().trim().min(1, "Summary cannot be empty").max(4000),
  strengths: z.string().max(1000).optional(),
  target: z.string().max(1000).optional(),
  homeActivity: z.string().max(1000).optional(),
})

function edits(fd: FormData) {
  const parsed = editSchema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return { error: parsed.error.issues[0]!.message } as const
  const d = parsed.data
  return { id: d.id, summary: d.summary, strengths: d.strengths?.trim() || null, target: d.target?.trim() || null, homeActivity: d.homeActivity?.trim() || null } as const
}

export async function saveReportAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...TEACH)
    const e = edits(fd)
    if ("error" in e) return fail(e.error)
    const r = await db.weeklyReport.findUniqueOrThrow({ where: { id: e.id } })
    if (r.status === "SENT" || r.status === "SUPERSEDED") return fail("Sent reports cannot be edited.")
    await db.weeklyReport.update({
      where: { id: e.id },
      data: { summary: e.summary, strengths: e.strengths, target: e.target, homeActivity: e.homeActivity, status: r.status === "DRAFT" ? "AWAITING_APPROVAL" : r.status },
    })
    await audit({ actor: user, action: "report.edited", entityType: "WeeklyReport", entityId: e.id, summary: "Weekly report draft edited" })
    revalidatePath(`/app/reports/${e.id}`)
    return { ok: true, message: "Draft saved" }
  } catch (err) {
    return fail(err)
  }
}

export async function approveSendAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...TEACH)
    const e = edits(fd)
    if ("error" in e) return fail(e.error)
    if (fd.get("confirmRecipients") !== "on") return fail("Confirm the recipients before sending.")
    const r = await db.weeklyReport.findUniqueOrThrow({ where: { id: e.id } })
    // Re-check attendance flag against current data so it isn't stale.
    if (r.flags.includes("MISSING_ATTENDANCE") && !(await hasMissingAttendance(r.learnerId, r.periodStart, r.periodEnd))) {
      await db.weeklyReport.update({ where: { id: r.id }, data: { flags: r.flags.filter((f) => f !== "MISSING_ATTENDANCE") } })
    }
    await approveAndSendReport(e.id, user, { summary: e.summary, strengths: e.strengths, target: e.target, homeActivity: e.homeActivity })
    revalidatePath("/app/reports")
    revalidatePath(`/app/reports/${e.id}`)
    return { ok: true, message: "Approved and sent to authorised guardians" }
  } catch (err) {
    return fail(err)
  }
}

export async function holdReportAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...TEACH)
    const id = String(fd.get("id"))
    const reason = String(fd.get("reason") ?? "").trim()
    if (reason.length < 3) return fail("Give a reason for the hold")
    const r = await db.weeklyReport.findUniqueOrThrow({ where: { id } })
    if (r.status === "SENT") return fail("This report has already been sent.")
    await db.weeklyReport.update({ where: { id }, data: { status: "HELD", holdReason: reason } })
    await audit({ actor: user, action: "report.held", entityType: "WeeklyReport", entityId: id, summary: `Report held: ${reason}` })
    revalidatePath("/app/reports")
    return { ok: true, message: "Report held" }
  } catch (err) {
    return fail(err)
  }
}

export async function releaseHoldAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...TEACH)
    const id = String(fd.get("id"))
    const r = await db.weeklyReport.findUniqueOrThrow({ where: { id } })
    if (r.status !== "HELD") return fail("Report is not on hold")
    const recipients = await db.guardianLearner.count({ where: { learnerId: r.learnerId, receivesReports: true, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] } })
    if (!recipients) return fail("No guardian is set to receive reports — update the family's permissions first.")
    await db.weeklyReport.update({ where: { id }, data: { status: "AWAITING_APPROVAL", holdReason: null } })
    await audit({ actor: user, action: "report.hold_released", entityType: "WeeklyReport", entityId: id, summary: "Report hold released" })
    revalidatePath("/app/reports")
    return { ok: true, message: "Hold released — ready for approval" }
  } catch (err) {
    return fail(err)
  }
}

export async function recheckFlagsAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    await assertStaff(...TEACH)
    const id = String(fd.get("id"))
    const r = await db.weeklyReport.findUniqueOrThrow({ where: { id } })
    const missing = await hasMissingAttendance(r.learnerId, r.periodStart, r.periodEnd)
    const flags = r.flags.filter((f) => f !== "MISSING_ATTENDANCE")
    if (missing) flags.push("MISSING_ATTENDANCE")
    await db.weeklyReport.update({ where: { id }, data: { flags } })
    revalidatePath(`/app/reports/${id}`)
    return { ok: true, message: missing ? "Attendance is still missing for this week" : "Attendance complete — flag cleared" }
  } catch (err) {
    return fail(err)
  }
}

export async function batchApproveAction(ids: string[]): Promise<ActionResult<{ sent: number; skipped: { id: string; reason: string }[] }>> {
  let user
  try {
    user = await assertStaff(...TEACH)
  } catch (e) {
    return fail(e)
  }
  const reports = await db.weeklyReport.findMany({ where: { id: { in: ids } } })
  let sent = 0
  const skipped: { id: string; reason: string }[] = []
  for (const r of reports) {
    if (r.flags.length) { skipped.push({ id: r.id, reason: "has flags — review individually" }); continue }
    if (!["AWAITING_APPROVAL", "DRAFT", "APPROVED"].includes(r.status)) { skipped.push({ id: r.id, reason: `status ${r.status.toLowerCase()}` }); continue }
    try {
      await approveAndSendReport(r.id, user)
      sent++
    } catch (e) {
      skipped.push({ id: r.id, reason: (e as Error).message })
    }
  }
  revalidatePath("/app/reports")
  return {
    ok: true,
    message: `${sent} report${sent === 1 ? "" : "s"} sent${skipped.length ? `, ${skipped.length} skipped` : ""}`,
    data: { sent, skipped },
  }
}

export async function resendDeliveryAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...TEACH)
    const outboxId = String(fd.get("outboxId"))
    const reportId = String(fd.get("reportId"))
    const ev = await db.outboxEvent.findUniqueOrThrow({ where: { id: outboxId } })
    if (!ev.idempotencyKey.startsWith(`report-${reportId}-`)) return fail("Delivery does not belong to this report")
    if (!["FAILED", "DEAD"].includes(ev.status)) return fail("Only failed deliveries can be retried")
    await replayOutbox(outboxId)
    await audit({ actor: user, action: "report.delivery_retry", entityType: "WeeklyReport", entityId: reportId, summary: `Retry queued for delivery to ${ev.recipient}` })
    revalidatePath(`/app/reports/${reportId}`)
    return { ok: true, message: "Retry queued — it will go out on the next automation run" }
  } catch (err) {
    return fail(err)
  }
}
