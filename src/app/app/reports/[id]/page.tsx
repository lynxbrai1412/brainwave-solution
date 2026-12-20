import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, CircleAlertIcon, MailIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ATTENDANCE_LABEL, MASTERY_LABEL, REPORT_STATUS_LABEL, SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime, formatScore, formatShortDate } from "@/lib/format"
import { FLAG_LABEL, deliveriesFor } from "../_lib"
import { ReportEditor } from "../_components/report-editor"
import { RecheckFlagsButton, ResendButton } from "../_components/report-buttons"

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const r = await db.weeklyReport.findUnique({ where: { id }, include: { learner: true } })
  if (!r) notFound()
  const [evidence, bookings, links, deliveries, approver, otherVersions] = await Promise.all([
    db.evidence.findMany({
      where: { id: { in: r.evidenceIds } },
      include: { objective: true, occurrence: { include: { group: true } } },
      orderBy: { createdAt: "asc" },
    }),
    db.booking.findMany({
      where: { learnerId: r.learnerId, occurrence: { startsAt: { gte: r.periodStart, lte: r.periodEnd } } },
      include: { occurrence: { include: { group: true } }, attendance: true },
      orderBy: { occurrence: { startsAt: "asc" } },
    }),
    db.guardianLearner.findMany({
      where: { learnerId: r.learnerId, OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] },
      include: { guardian: true },
    }),
    deliveriesFor([r.id]),
    r.approvedById ? db.user.findUnique({ where: { id: r.approvedById }, select: { name: true } }) : null,
    db.weeklyReport.findMany({ where: { learnerId: r.learnerId, periodStart: r.periodStart, id: { not: r.id } }, select: { id: true, version: true, status: true } }),
  ])
  const recipients = links.filter((l) => l.receivesReports)
  const excluded = links.filter((l) => !l.receivesReports)
  const childName = r.learner.preferredName || r.learner.firstName
  const editable = !["SENT", "SUPERSEDED"].includes(r.status)
  const blocking = r.flags.includes("MISSING_ATTENDANCE")
  const del = deliveries.get(r.id) ?? []
  void user

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/reports"><ArrowLeftIcon /> Weekly reports</Link></Button>
      <PageHeader
        eyebrow={`Week of ${formatShortDate(r.periodStart)} – ${formatShortDate(r.periodEnd)} · version ${r.version}`}
        title={<>{childName} {r.learner.lastName} <span className="text-base font-normal text-muted-foreground">· {YEAR_LABEL[r.learner.yearGroup]}</span></>}
        actions={<StatusBadge status={r.status} label={REPORT_STATUS_LABEL[r.status]} />}
      />

      {r.status === "HELD" && (
        <Alert><CircleAlertIcon /><AlertTitle>On hold</AlertTitle><AlertDescription>{r.holdReason ?? "No reason recorded."}</AlertDescription></Alert>
      )}
      {r.flags.length > 0 && editable && (
        <Alert variant={blocking ? "destructive" : "default"}>
          <CircleAlertIcon />
          <AlertTitle>{blocking ? "Cannot send yet" : "Check before sending"}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {r.flags.map((f) => (
                <li key={f}>
                  {FLAG_LABEL[f] ?? f}
                  {f === "MISSING_ATTENDANCE" && " — record attendance for this week's past sessions, then recheck."}
                  {f === "MISSING_EVIDENCE" && " — no skills were assessed. The report will say so; never add evidence that wasn't observed."}
                  {f === "LATE_CORRECTION" && " — evidence changed after drafting; review the text."}
                  {f === "NO_SESSION" && " — consider holding or sending a short non-attendance note."}
                </li>
              ))}
            </ul>
            {blocking && <div className="mt-2"><RecheckFlagsButton id={r.id} /></div>}
          </AlertDescription>
        </Alert>
      )}
      {otherVersions.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Other versions for this week: {otherVersions.map((v) => <Link key={v.id} href={`/app/reports/${v.id}`} className="mr-2 underline">v{v.version} ({v.status.toLowerCase()})</Link>)}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Attendance this week</CardTitle>
              <CardDescription>{r.attendanceNote}</CardDescription>
            </CardHeader>
            <CardContent>
              {bookings.length === 0 ? (
                <p className="text-sm text-muted-foreground">No bookings this week.</p>
              ) : (
                <ul className="divide-y rounded-lg border text-sm">
                  {bookings.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span>
                        <Link href={`/app/sessions/${b.occurrenceId}`} className="font-medium hover:underline">{b.occurrence.group.name}</Link>
                        <span className="block text-xs text-muted-foreground">{formatDateTime(b.occurrence.startsAt)}{b.occurrence.status === "CANCELLED" ? " · session cancelled" : ""}</span>
                      </span>
                      <StatusBadge status={b.attendance?.status ?? "NOT_RECORDED"} label={ATTENDANCE_LABEL[b.attendance?.status ?? "NOT_RECORDED"]} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Evidence used</CardTitle>
              <CardDescription>The draft is built only from these tutor-recorded observations.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {evidence.length === 0 && <p className="text-sm text-muted-foreground">No evidence recorded for this week.</p>}
              {evidence.map((e) => (
                <div key={e.id} className="space-y-1 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{e.objective?.code ?? "No objective"}</span>
                    <div className="flex gap-1">
                      <StatusBadge status={e.level} label={MASTERY_LABEL[e.level]} />
                      {e.scoreNum != null && <Badge variant="outline" className="tabular-nums">{formatScore(e.scoreNum, e.scoreDen)}</Badge>}
                    </div>
                  </div>
                  <p className="font-medium">{e.objective?.description ?? "General observation"}</p>
                  {e.occurrence && <p className="text-xs text-muted-foreground">{SUBJECT_LABEL[e.occurrence.group.subject]} · {formatDate(e.occurrence.startsAt)}{e.independence ? ` · ${e.independence.toLowerCase()}` : ""}{e.workbookPages ? ` · ${e.workbookPages}` : ""}</p>}
                  {e.observation && <p>{e.observation}</p>}
                  {e.nextAction && <p className="text-xs"><span className="text-muted-foreground">Next:</span> {e.nextAction}</p>}
                  {e.homework && <p className="text-xs"><span className="text-muted-foreground">Home:</span> {e.homework}</p>}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <ReportEditor
            report={{ id: r.id, summary: r.summary, strengths: r.strengths ?? "", target: r.target ?? "", homeActivity: r.homeActivity ?? "", status: r.status }}
            childName={childName}
            yearLabel={YEAR_LABEL[r.learner.yearGroup]}
            period={`${formatShortDate(r.periodStart)} – ${formatShortDate(r.periodEnd)}`}
            editable={editable}
            blocked={blocking}
            recipients={recipients.map((l) => ({ name: `${l.guardian.firstName} ${l.guardian.lastName}`, email: l.guardian.email, relationship: l.relationship }))}
          />
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><MailIcon className="size-4" /> Recipients &amp; delivery</CardTitle>
              <CardDescription>Only guardians permitted to receive reports for {childName}.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {recipients.length === 0 ? (
                <p className="text-destructive">No guardian is set to receive reports.</p>
              ) : (
                <ul className="space-y-1.5">
                  {recipients.map((l) => {
                    const d = del.find((x) => x.recipient === l.guardian.email)
                    return (
                      <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{l.guardian.firstName} {l.guardian.lastName} <span className="text-muted-foreground">({l.relationship.toLowerCase()}) · {l.guardian.email}</span></span>
                        {d ? (
                          <span className="flex items-center gap-2">
                            <StatusBadge status={d.status} label={d.status === "SENT" ? `Delivered ${d.sentAt ? formatDateTime(d.sentAt) : ""}` : d.status === "PENDING" ? "Queued" : d.status === "DEAD" ? "Failed (gave up)" : "Failed — will retry"} />
                            {(d.status === "FAILED" || d.status === "DEAD") && <ResendButton outboxId={d.id} reportId={r.id} />}
                          </span>
                        ) : r.status === "SENT" ? <span className="text-xs text-muted-foreground">No delivery record</span> : null}
                      </li>
                    )
                  })}
                </ul>
              )}
              {del.some((d) => d.lastError) && <p className="text-xs text-destructive">Last error: {del.find((d) => d.lastError)?.lastError}</p>}
              {excluded.length > 0 && (
                <p className="text-xs text-muted-foreground">Not receiving reports: {excluded.map((l) => `${l.guardian.firstName} ${l.guardian.lastName}`).join(", ")}</p>
              )}
              {r.approvedAt && <p className="text-xs text-muted-foreground">Approved by {approver?.name ?? "staff"} on {formatDateTime(r.approvedAt)}{r.readAt ? ` · read by family ${formatDateTime(r.readAt)}` : ""}</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
