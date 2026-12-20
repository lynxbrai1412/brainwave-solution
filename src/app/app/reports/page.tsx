import Link from "next/link"
import { FileTextIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { Button } from "@/components/ui/button"
import type { Prisma } from "@/generated/prisma/client"
import { cn } from "@/lib/utils"
import { formatShortDate } from "@/lib/format"
import { YEAR_SHORT } from "@/lib/constants"
import { FLAG_LABEL, deliveriesFor, deliverySummary } from "./_lib"
import { GenerateDraftsButtons } from "./_components/generate-drafts"
import { ReportsTable, type ReportRow } from "./_components/reports-table"

export const metadata = { title: "Weekly reports" }

const TABS = [
  { key: "AWAITING_APPROVAL", label: "Awaiting approval" },
  { key: "DRAFT", label: "Draft" },
  { key: "HELD", label: "Held" },
  { key: "SENT", label: "Sent" },
  { key: "FAILED", label: "Send failed" },
] as const

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ status?: string; flag?: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const status = TABS.some((t) => t.key === sp.status) ? sp.status! : "AWAITING_APPROVAL"
  const flag = sp.flag && FLAG_LABEL[sp.flag] ? sp.flag : undefined

  // "Send failed" = report status FAILED or any failed/dead delivery attempt for a sent report.
  const failedKeys = status === "FAILED"
    ? await db.outboxEvent.findMany({ where: { template: "weekly_report", status: { in: ["FAILED", "DEAD"] } }, select: { idempotencyKey: true } })
    : []
  const failedIds = failedKeys.map((k) => k.idempotencyKey.split("-")[1]!).filter(Boolean)

  const where: Prisma.WeeklyReportWhereInput =
    status === "FAILED"
      ? { OR: [{ status: "FAILED" }, { id: { in: failedIds } }] }
      : { status: status as never }
  if (flag) where.flags = { has: flag }

  const [reports, counts, flagCounts] = await Promise.all([
    db.weeklyReport.findMany({
      where,
      include: { learner: { select: { firstName: true, lastName: true, preferredName: true, yearGroup: true } } },
      orderBy: [{ periodStart: "desc" }, { learner: { firstName: "asc" } }],
      take: 200,
    }),
    db.weeklyReport.groupBy({ by: ["status"], _count: true }),
    db.weeklyReport.findMany({ where: { status: { in: ["AWAITING_APPROVAL", "DRAFT", "HELD"] } }, select: { flags: true } }),
  ])
  const deliveries = await deliveriesFor(reports.map((r) => r.id))
  const countOf = (k: string) => (k === "FAILED" ? (counts.find((c) => c.status === "FAILED")?._count ?? 0) + new Set(failedIds).size : counts.find((c) => c.status === k)?._count ?? 0)
  const flagTotals = Object.keys(FLAG_LABEL).map((f) => ({ f, n: flagCounts.filter((r) => r.flags.includes(f)).length }))

  const rows: ReportRow[] = reports.map((r) => ({
    id: r.id,
    learner: `${r.learner.preferredName || r.learner.firstName} ${r.learner.lastName}`,
    year: YEAR_SHORT[r.learner.yearGroup],
    period: `${formatShortDate(r.periodStart)} – ${formatShortDate(r.periodEnd)}`,
    status: r.status,
    flags: r.flags,
    holdReason: r.holdReason,
    excerpt: r.summary.slice(0, 140),
    delivery: deliverySummary(deliveries.get(r.id)),
    version: r.version,
  }))

  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const m = { status, flag, ...patch }
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, v)
    return `/app/reports?${p.toString()}`
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Weekly reports"
        description="Drafts are built only from recorded attendance and evidence. Review, edit and approve each one before it reaches families."
        actions={<GenerateDraftsButtons />}
      />
      <nav aria-label="Report status" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href({ status: t.key, flag: undefined })}
            aria-current={status === t.key ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground", status === t.key && "bg-background text-foreground shadow-sm")}
          >
            {t.label} <span className="ml-1 text-xs tabular-nums opacity-70">{countOf(t.key)}</span>
          </Link>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Flags:</span>
        <Button size="xs" variant={!flag ? "secondary" : "ghost"} asChild><Link href={href({ flag: undefined })}>Any</Link></Button>
        {flagTotals.map(({ f, n }) => (
          <Button key={f} size="xs" variant={flag === f ? "secondary" : "ghost"} asChild>
            <Link href={href({ flag: f })}>{FLAG_LABEL[f]} ({n})</Link>
          </Button>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<FileTextIcon />} title="Nothing here" description={status === "AWAITING_APPROVAL" ? "No reports are waiting. Generate drafts after the weekly cutoff." : "No reports in this view."} />
      ) : (
        <ReportsTable rows={rows} allowBatch={status === "AWAITING_APPROVAL" || status === "DRAFT"} flagLabels={FLAG_LABEL} />
      )}
    </div>
  )
}
