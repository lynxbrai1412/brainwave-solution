import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, HomeIcon, MessageSquareIcon, StarIcon, TargetIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { requireGuardian } from "@/lib/server/auth"
import { guardianLearnerLink } from "@/lib/server/access"
import { db } from "@/lib/db"
import { YEAR_LABEL } from "@/lib/constants"
import { formatDate } from "@/lib/format"
import { childName } from "../../_lib/data"
import { PrintButton } from "../../_components/print-button"

export const metadata = { title: "Progress update" }

export default async function ReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params
  const user = await requireGuardian()
  const r = await db.weeklyReport.findFirst({
    where: { id: reportId, status: "SENT", recipients: { has: user.guardianId } },
    include: { learner: true },
  })
  if (!r) notFound()
  const link = await guardianLearnerLink(user.guardianId, r.learnerId)
  if (!link || !link.receivesReports) notFound()
  if (!r.readAt) await db.weeklyReport.update({ where: { id: r.id }, data: { readAt: new Date() } })
  const name = childName(r.learner)

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="no-print flex items-center justify-between">
        <Button asChild variant="ghost" size="sm"><Link href="/portal/reports"><ArrowLeftIcon /> All updates</Link></Button>
        <PrintButton label="Print" />
      </div>
      <Card>
        <CardHeader>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Weekly update · {YEAR_LABEL[r.learner.yearGroup]}</p>
          <CardTitle className="font-display text-2xl">{name}&apos;s week</CardTitle>
          <CardDescription>{formatDate(r.periodStart)} – {formatDate(r.periodEnd)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="leading-relaxed">{r.summary}</p>
          {r.strengths && (
            <section className="flex gap-3 rounded-lg bg-success/10 p-3">
              <StarIcon className="mt-0.5 size-4 shrink-0 text-success" />
              <div><h2 className="text-sm font-semibold">Strengths</h2><p className="text-sm">{r.strengths}</p></div>
            </section>
          )}
          {r.target && (
            <section className="flex gap-3 rounded-lg bg-accent/50 p-3">
              <TargetIcon className="mt-0.5 size-4 shrink-0 text-primary" />
              <div><h2 className="text-sm font-semibold">Next step</h2><p className="text-sm">{r.target}</p></div>
            </section>
          )}
          {r.homeActivity && (
            <section className="flex gap-3 rounded-lg border p-3">
              <HomeIcon className="mt-0.5 size-4 shrink-0 text-primary" />
              <div><h2 className="text-sm font-semibold">Try at home</h2><p className="text-sm">{r.homeActivity}</p></div>
            </section>
          )}
          {r.attendanceNote && <p className="text-sm text-muted-foreground">Attendance this week: {r.attendanceNote}.</p>}
        </CardContent>
        <CardFooter className="flex flex-col items-start gap-3 border-t sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">Tutor approved{r.approvedAt ? ` on ${formatDate(r.approvedAt)}` : ""}; not a school grade.</p>
          <Button asChild size="sm" variant="outline" className="no-print">
            <Link href={`/portal/messages?new=1&child=${r.learnerId}&subject=${encodeURIComponent(`About ${name}'s update (${formatDate(r.periodStart)})`)}`}><MessageSquareIcon /> Reply to tutor</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
