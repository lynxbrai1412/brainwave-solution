import "server-only"
import { db } from "@/lib/db"
import { MASTERY_LABEL, SUBJECT_LABEL } from "@/lib/constants"
import { formatDate, formatScore } from "@/lib/format"
import { londonWeekRange } from "@/lib/time"
import { enqueueMessage } from "./outbox"
import { audit } from "./audit"
import type { CurrentUser } from "./auth"

/**
 * Draft per-child weekly summaries strictly from recorded evidence and attendance (COM-02).
 * Never invents marks; never includes incident, medical or other children's data.
 * Idempotent per learner + period: existing reports are left alone.
 */
export async function draftWeeklyReports(weekOf: Date = new Date(), opts: { refresh?: boolean } = {}) {
  const { start, end } = londonWeekRange(weekOf)
  const bookings = await db.booking.findMany({
    where: {
      occurrence: { startsAt: { gte: start, lte: end } },
      status: { in: ["CONFIRMED", "COMPLETED", "CANCELLED"] },
      type: { in: ["REGULAR", "MAKEUP", "TRIAL"] },
    },
    include: { occurrence: { include: { group: true } }, attendance: true, learner: true },
  })
  const byLearner = new Map<string, typeof bookings>()
  for (const b of bookings) {
    const arr = byLearner.get(b.learnerId) ?? []
    arr.push(b)
    byLearner.set(b.learnerId, arr)
  }

  let created = 0
  for (const [learnerId, items] of byLearner) {
    const exists = await db.weeklyReport.findFirst({ where: { learnerId, periodStart: start }, orderBy: { version: "desc" } })
    // Sent/approved reports are never rewritten here; unsent drafts are rebuilt only on explicit refresh.
    if (exists && (!opts.refresh || !["DRAFT", "AWAITING_APPROVAL"].includes(exists.status))) continue
    const learner = items[0]!.learner
    const evidence = await db.evidence.findMany({
      where: { learnerId, occurrence: { startsAt: { gte: start, lte: end } }, supersededById: null },
      include: { objective: true, occurrence: { include: { group: true } } },
      orderBy: { createdAt: "asc" },
    })

    const flags: string[] = []
    const lines: string[] = []
    const name = learner.preferredName || learner.firstName

    const delivered = items.filter((b) => b.status !== "CANCELLED" && b.occurrence.status === "DELIVERED")
    const tutorCancelled = items.filter((b) => b.occurrence.status === "CANCELLED")
    const upcomingOrUnrecorded = items.filter(
      (b) => b.status !== "CANCELLED" && b.occurrence.status !== "DELIVERED" && b.occurrence.status !== "CANCELLED",
    )
    if (upcomingOrUnrecorded.some((b) => b.occurrence.startsAt < new Date())) flags.push("MISSING_ATTENDANCE")

    const attended = delivered.filter((b) => b.attendance && ["PRESENT", "LATE"].includes(b.attendance.status))
    const absent = delivered.filter((b) => b.attendance && ["ABSENT", "EXCUSED"].includes(b.attendance.status))

    for (const b of attended) {
      lines.push(`${name} attended ${SUBJECT_LABEL[b.occurrence.group.subject]} on ${formatDate(b.occurrence.startsAt)}.`)
    }
    for (const b of absent) {
      lines.push(`${name} was not able to attend ${SUBJECT_LABEL[b.occurrence.group.subject]} on ${formatDate(b.occurrence.startsAt)}.`)
    }
    for (const b of tutorCancelled) {
      lines.push(`The ${SUBJECT_LABEL[b.occurrence.group.subject]} session on ${formatDate(b.occurrence.startsAt)} was cancelled by Study Sprouts.`)
    }

    const assessed = evidence.filter((e) => e.level !== "NOT_ASSESSED")
    if (attended.length && !assessed.length) flags.push("MISSING_EVIDENCE")

    for (const e of assessed) {
      const obj = e.objective ? e.objective.description.replace(/\.$/, "") : "the lesson objective"
      const score = e.scoreNum != null && e.scoreDen != null ? ` (${formatScore(e.scoreNum, e.scoreDen)})` : ""
      const indep = e.independence ? `, ${e.independence.toLowerCase()}` : ""
      lines.push(`Working on: ${obj} — ${MASTERY_LABEL[e.level].toLowerCase()}${indep}${score}.${e.observation ? " " + e.observation : ""}`)
    }

    const strengths = assessed
      .filter((e) => e.level === "SECURE" || e.level === "EXTENDING")
      .map((e) => e.objective?.description ?? "")
      .filter(Boolean)
    const target = [...evidence].reverse().find((e) => e.nextAction)?.nextAction ?? null
    const home = [...evidence].reverse().find((e) => e.homework)?.homework ?? null

    const notAssessedNote = !assessed.length && attended.length ? " No skills were formally assessed this week." : ""
    const summary =
      (lines.length ? lines.join(" ") : `${name} had no sessions this week.`) + notAssessedNote
    if (!delivered.length && !tutorCancelled.length && !upcomingOrUnrecorded.length) flags.push("NO_SESSION")

    const recipients = await db.guardianLearner.count({ where: { learnerId, receivesReports: true, effectiveTo: null } })

    if (exists) {
      await db.weeklyReport.update({
        where: { id: exists.id },
        data: {
          summary,
          strengths: strengths.length ? strengths.join("; ") : null,
          target,
          homeActivity: home,
          attendanceNote: `${attended.length} attended, ${absent.length} absent, ${tutorCancelled.length} cancelled by tutor`,
          evidenceIds: evidence.map((e) => e.id),
          flags,
        },
      })
      created++
      continue
    }
    await db.weeklyReport.create({
      data: {
        learnerId,
        periodStart: start,
        periodEnd: end,
        summary,
        strengths: strengths.length ? strengths.join("; ") : null,
        target,
        homeActivity: home,
        attendanceNote: `${attended.length} attended, ${absent.length} absent, ${tutorCancelled.length} cancelled by tutor`,
        evidenceIds: evidence.map((e) => e.id),
        flags,
        status: recipients ? "AWAITING_APPROVAL" : "HELD",
        holdReason: recipients ? null : "No guardian is set to receive reports",
      },
    })
    created++
  }
  return created
}

/** Tutor approves and sends (COM-03/04). Blocks on unresolved attendance flags. */
export async function approveAndSendReport(reportId: string, actor: CurrentUser, edits?: {
  summary?: string
  strengths?: string | null
  target?: string | null
  homeActivity?: string | null
}) {
  return db.$transaction(async (tx) => {
    const r = await tx.weeklyReport.findUniqueOrThrow({ where: { id: reportId }, include: { learner: true } })
    if (r.status === "SENT") return r
    if (r.status === "HELD") throw new Error(`Report is on hold: ${r.holdReason ?? "resolve the hold first"}`)
    // Re-check attendance live so a flag raised earlier clears once attendance is recorded.
    const unrecorded = await tx.booking.count({
      where: {
        learnerId: r.learnerId,
        status: { in: ["CONFIRMED", "COMPLETED"] },
        occurrence: { startsAt: { gte: r.periodStart, lte: r.periodEnd, lt: new Date() }, status: { not: "CANCELLED" } },
        OR: [{ attendance: null }, { attendance: { status: "NOT_RECORDED" } }],
      },
    })
    if (unrecorded > 0) throw new Error("Record attendance for this week's sessions before sending.")
    if (r.flags.includes("MISSING_ATTENDANCE")) {
      await tx.weeklyReport.update({ where: { id: r.id }, data: { flags: r.flags.filter((f) => f !== "MISSING_ATTENDANCE") } })
    }
    const summary = edits?.summary ?? r.summary
    if (!summary.trim()) throw new Error("Summary cannot be empty")

    const links = await tx.guardianLearner.findMany({
      where: { learnerId: r.learnerId, receivesReports: true, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] },
      include: { guardian: true },
    })
    if (!links.length) throw new Error("No authorised guardian is set to receive reports.")

    const updated = await tx.weeklyReport.update({
      where: { id: r.id },
      data: {
        summary,
        strengths: edits?.strengths !== undefined ? edits.strengths : r.strengths,
        target: edits?.target !== undefined ? edits.target : r.target,
        homeActivity: edits?.homeActivity !== undefined ? edits.homeActivity : r.homeActivity,
        status: "SENT",
        approvedById: actor.id,
        approvedAt: new Date(),
        sentAt: new Date(),
        recipients: links.map((l) => l.guardianId),
      },
    })
    for (const l of links) {
      await enqueueMessage({
        template: "weekly_report",
        recipient: l.guardian.email,
        subject: "Your weekly Study Sprouts update is ready", // no sensitive detail in subject
        body: `A new progress update for ${r.learner.preferredName || r.learner.firstName} is available in your parent portal.`,
        idempotencyKey: `report-${r.id}-v${r.version}-${l.guardianId}`,
      }, tx)
    }
    await audit({ actor, action: "report.sent", entityType: "WeeklyReport", entityId: r.id, summary: `Weekly report for ${r.learner.firstName} approved and sent to ${links.length} guardian(s)` }, tx)
    return updated
  })
}
