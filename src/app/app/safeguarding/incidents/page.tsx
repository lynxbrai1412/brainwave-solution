import Link from "next/link"
import { PlusIcon, ShieldAlertIcon } from "lucide-react"
import type { IncidentStatus } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { logRestrictedView, CATEGORY_LABEL, INCIDENT_CATEGORIES } from "../_lib/shared"
import { INCIDENT_STATUS_LABEL } from "../_lib/transitions"

const STATUSES: (IncidentStatus | "ALL" | "ACTIVE")[] = ["ACTIVE", "ALL", "OPEN", "ACTION_REQUIRED", "REFERRED", "RESOLVED", "REVIEWED"]

export default async function IncidentsPage({ searchParams }: { searchParams: Promise<{ status?: string; category?: string }> }) {
  const user = await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  await logRestrictedView(user, "incident list")
  const sp = await searchParams
  const status = (sp.status ?? "ACTIVE") as (typeof STATUSES)[number]
  const category = sp.category && (INCIDENT_CATEGORIES as readonly string[]).includes(sp.category) ? sp.category : undefined
  const incidents = await db.incident.findMany({
    where: {
      ...(status === "ACTIVE" ? { status: { in: ["OPEN", "ACTION_REQUIRED", "REFERRED"] } } : status === "ALL" ? {} : { status: status as IncidentStatus }),
      ...(category ? { category } : {}),
    },
    include: { learner: true },
    orderBy: { occurredAt: "desc" },
  })
  const reporters = new Map((await db.user.findMany({ where: { id: { in: incidents.map((i) => i.reportedById) } } })).map((u) => [u.id, u.name]))
  const link = (s: string, c?: string) => `/app/safeguarding/incidents?status=${s}${c ? `&category=${c}` : ""}`
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <Button key={s} asChild size="sm" variant={status === s ? "default" : "outline"} className="h-8 rounded-full">
              <Link href={link(s, category)}>{s === "ACTIVE" ? "Active" : s === "ALL" ? "All" : INCIDENT_STATUS_LABEL[s as IncidentStatus]}</Link>
            </Button>
          ))}
        </div>
        <Button asChild><Link href="/app/safeguarding/incidents/new"><PlusIcon /> Record incident</Link></Button>
      </div>
      <div className="flex flex-wrap gap-1.5 text-sm">
        <span className="py-1 text-muted-foreground">Category:</span>
        <Link href={link(status)} className={!category ? "font-medium underline" : "text-muted-foreground hover:underline"}>Any</Link>
        {INCIDENT_CATEGORIES.map((c) => (
          <Link key={c} href={link(status, c)} className={category === c ? "font-medium underline" : "text-muted-foreground hover:underline"}>{CATEGORY_LABEL[c]}</Link>
        ))}
      </div>
      {incidents.length === 0 ? (
        <EmptyState icon={<ShieldAlertIcon />} title="No incidents in this view" description="Records are never deleted — change the filter to see resolved and reviewed incidents." />
      ) : (
        <Card className="py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader><TableRow><TableHead className="pl-4">When</TableHead><TableHead>Category</TableHead><TableHead>Learner</TableHead><TableHead className="hidden md:table-cell">Summary</TableHead><TableHead className="hidden sm:table-cell">Reported by</TableHead><TableHead className="pr-4">Status</TableHead></TableRow></TableHeader>
              <TableBody>
                {incidents.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="pl-4 whitespace-nowrap"><Link className="font-medium underline-offset-4 hover:underline" href={`/app/safeguarding/incidents/${i.id}`}>{formatDateTime(i.occurredAt)}</Link></TableCell>
                    <TableCell>{CATEGORY_LABEL[i.category] ?? i.category}</TableCell>
                    <TableCell>{i.learner ? `${i.learner.firstName} ${i.learner.lastName}` : "—"}</TableCell>
                    <TableCell className="hidden max-w-sm truncate md:table-cell">{i.description}</TableCell>
                    <TableCell className="hidden sm:table-cell">{reporters.get(i.reportedById) ?? "—"}</TableCell>
                    <TableCell className="pr-4"><StatusBadge status={i.status} label={INCIDENT_STATUS_LABEL[i.status]} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
