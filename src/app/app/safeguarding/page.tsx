import Link from "next/link"
import { addDays } from "date-fns"
import { AlertTriangleIcon, BadgeCheckIcon, ClipboardListIcon, FileLockIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDate, formatDateTime } from "@/lib/format"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { StatCard } from "@/components/app/stat-card"
import { StatusBadge } from "@/components/app/status-badge"
import { EmergencyCard } from "./_lib/emergency-card"
import { logRestrictedView, CATEGORY_LABEL, STAFF_CHECK_TYPES } from "./_lib/shared"
import { readinessGaps } from "./_lib/readiness"
import { INCIDENT_STATUS_LABEL } from "./_lib/transitions"

export default async function SafeguardingOverview() {
  const user = await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  await logRestrictedView(user, "safeguarding overview")
  const soon = addDays(new Date(), 45)
  const [open, checks, gaps, requests] = await Promise.all([
    db.incident.findMany({ where: { status: { in: ["OPEN", "ACTION_REQUIRED", "REFERRED"] } }, orderBy: { occurredAt: "desc" }, include: { learner: true } }),
    db.staffCheck.findMany({ where: { expiresAt: { lte: soon } }, include: { user: true }, orderBy: { expiresAt: "asc" } }),
    readinessGaps(),
    db.dataRequest.count({ where: { status: { in: ["RECEIVED", "IN_PROGRESS"] } } }),
  ])
  return (
    <div className="space-y-6">
      <EmergencyCard />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Open incidents" value={open.length} icon={<AlertTriangleIcon />} href="/app/safeguarding/incidents" tone={open.length ? "warning" : "default"} />
        <StatCard label="Learners not attend-ready" value={gaps.length} icon={<ClipboardListIcon />} href="/app/safeguarding/readiness" tone={gaps.length ? "warning" : "default"} />
        <StatCard label="Checks expiring ≤ 45 days" value={checks.length} icon={<BadgeCheckIcon />} href="/app/safeguarding/staff" tone={checks.length ? "warning" : "default"} />
        <StatCard label="Open data requests" value={requests} icon={<FileLockIcon />} href="/app/safeguarding/data-requests" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between"><CardTitle className="text-base">Open incidents & concerns</CardTitle><Button asChild size="sm"><Link href="/app/safeguarding/incidents/new">Record incident</Link></Button></CardHeader>
          <CardContent className="space-y-2">
            {open.length === 0 && <p className="text-sm text-muted-foreground">No open incidents.</p>}
            {open.map((i) => (
              <Link key={i.id} href={`/app/safeguarding/incidents/${i.id}`} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm hover:bg-accent/40">
                <div>
                  <div className="font-medium">{CATEGORY_LABEL[i.category] ?? i.category}{i.learner && ` · ${i.learner.firstName} ${i.learner.lastName}`}</div>
                  <div className="text-muted-foreground">{formatDateTime(i.occurredAt)}</div>
                </div>
                <StatusBadge status={i.status} label={INCIDENT_STATUS_LABEL[i.status]} />
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Staff checks needing renewal</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {checks.length === 0 && <p className="text-sm text-muted-foreground">All checks are current for at least 45 days.</p>}
            {checks.map((c) => {
              const expired = c.expiresAt! <= new Date()
              return (
                <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                  <div><div className="font-medium">{c.user.name}</div><div className="text-muted-foreground">{STAFF_CHECK_TYPES[c.type] ?? c.type}</div></div>
                  <StatusBadge status={expired ? "EXPIRED" : "PENDING"} tone={expired ? "danger" : "warning"} label={expired ? `Expired ${formatDate(c.expiresAt!)}` : `Expires ${formatDate(c.expiresAt!)}`} />
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
