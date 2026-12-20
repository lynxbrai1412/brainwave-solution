import Link from "next/link"
import { FileTextIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { StatusBadge } from "@/components/app/status-badge"
import { requireGuardian } from "@/lib/server/auth"
import { db } from "@/lib/db"
import { formatDate, formatShortDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import { childName, familyLinks } from "../_lib/data"

export const metadata = { title: "Progress updates" }

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ child?: string }> }) {
  const { child } = await searchParams
  const user = await requireGuardian()
  const links = (await familyLinks(user.guardianId)).filter((l) => l.receivesReports)
  const allowed = links.map((l) => l.learnerId)
  const selected = child && allowed.includes(child) ? child : undefined
  const reports = await db.weeklyReport.findMany({
    where: { status: "SENT", recipients: { has: user.guardianId }, learnerId: selected ? selected : { in: allowed } },
    include: { learner: true },
    orderBy: { periodStart: "desc" },
    take: 60,
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Weekly progress updates" description="Personal updates from your tutor, based on what they observed in sessions. Tutor approved; not a school grade." />
      {links.length > 1 && (
        <nav aria-label="Filter by child" className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant={!selected ? "default" : "outline"}><Link href="/portal/reports">All children</Link></Button>
          {links.map((l) => (
            <Button key={l.learnerId} asChild size="sm" variant={selected === l.learnerId ? "default" : "outline"}>
              <Link href={`/portal/reports?child=${l.learnerId}`}>{childName(l.learner)}</Link>
            </Button>
          ))}
        </nav>
      )}
      {reports.length === 0 ? (
        <EmptyState icon={<FileTextIcon />} title="No updates yet" description="Your first weekly update will arrive after your child's sessions, once your tutor has approved it." />
      ) : (
        <ul className="space-y-2">
          {reports.map((r) => (
            <li key={r.id}>
              <Link href={`/portal/reports/${r.id}`} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring">
                <Card className={cn("gap-0 py-3 transition-colors hover:border-primary/40 hover:bg-accent/30", !r.readAt && "border-primary/40")}>
                  <CardContent className="flex items-start gap-3 px-4">
                    <div className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary"><FileTextIcon className="size-4" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{childName(r.learner)} · week of {formatShortDate(r.periodStart)}</p>
                        {!r.readAt && <StatusBadge status="NEW" label="New" />}
                      </div>
                      <p className="line-clamp-2 text-sm text-muted-foreground">{r.summary}</p>
                    </div>
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">{r.sentAt ? formatDate(r.sentAt) : ""}</span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
