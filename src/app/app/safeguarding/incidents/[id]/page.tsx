import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { StatusBadge } from "@/components/app/status-badge"
import { logRestrictedView, CATEGORY_LABEL } from "../../_lib/shared"
import { NEXT_STATUS, INCIDENT_STATUS_LABEL } from "../../_lib/transitions"
import { NoteForm, StatusControls } from "./incident-controls"

export default async function IncidentDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  const { id } = await params
  const inc = await db.incident.findUnique({ where: { id }, include: { learner: true, occurrence: { include: { group: true } } } })
  if (!inc) notFound()
  await logRestrictedView(user, "incident record", inc.id)
  const reporter = await db.user.findUnique({ where: { id: inc.reportedById } })
  const rows: [string, React.ReactNode][] = [
    ["Category", CATEGORY_LABEL[inc.category] ?? inc.category],
    ["Occurred", formatDateTime(inc.occurredAt)],
    ["Child", inc.learner ? <Link className="underline" href={`/app/learners/${inc.learner.id}`}>{inc.learner.firstName} {inc.learner.lastName}</Link> : "Not linked"],
    ["Session", inc.occurrence ? `${inc.occurrence.group.name} — ${formatDateTime(inc.occurrence.startsAt)}` : "Not linked"],
    ["Reported by", `${reporter?.name ?? "Unknown"} · ${formatDateTime(inc.createdAt)}`],
    ["Witnesses", inc.witnesses || "—"],
    ["Escalation", inc.escalation || "—"],
    ["Referral reference", inc.referralRef || "—"],
  ]
  return (
    <div className="max-w-4xl space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/app/safeguarding/incidents"><ArrowLeftIcon /> Incidents</Link></Button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{CATEGORY_LABEL[inc.category] ?? inc.category} — {formatDateTime(inc.occurredAt)}</h2>
          <p className="text-sm text-muted-foreground">Restricted record. Never deleted; not visible to parents or report automation.</p>
        </div>
        <StatusBadge status={inc.status} label={INCIDENT_STATUS_LABEL[inc.status]} />
      </div>
      <StatusControls incidentId={inc.id} hasReferral={!!inc.referralRef} options={NEXT_STATUS[inc.status].map((s) => ({ value: s, label: INCIDENT_STATUS_LABEL[s] }))} />
      <div className="grid gap-6 md:grid-cols-[1fr_280px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Factual observations</CardTitle></CardHeader>
            <CardContent><p className="whitespace-pre-wrap text-sm">{inc.description}</p></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Actions taken</CardTitle></CardHeader>
            <CardContent><p className="whitespace-pre-wrap text-sm">{inc.actionsTaken || "None recorded."}</p></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Follow-up log</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {inc.followUp ? (
                <ol className="space-y-2 text-sm">
                  {inc.followUp.split("\n").map((line, i) => <li key={i} className="rounded-md bg-muted/60 px-3 py-2">{line}</li>)}
                </ol>
              ) : <p className="text-sm text-muted-foreground">No follow-up recorded yet.</p>}
              <NoteForm incidentId={inc.id} />
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardContent>
            <dl className="space-y-3 text-sm">
              {rows.map(([k, v]) => (
                <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
