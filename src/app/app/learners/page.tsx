import Link from "next/link"
import { SproutIcon } from "lucide-react"
import type { Prisma } from "@/generated/prisma/client"
import type { LearnerStatus, Subject, YearGroup } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import { formatDate } from "@/lib/format"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { FilterBar } from "../_shared-c/filter-bar"
import { learnerScope } from "../_shared-c/scope"

export const metadata = { title: "Learners" }

const STATUSES: LearnerStatus[] = ["ENQUIRY", "TRIAL", "ACTIVE", "PAUSED", "WITHDRAWN", "INACTIVE"]

export default async function LearnersPage({ searchParams }: { searchParams: Promise<{ q?: string; year?: string; subject?: string; status?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
  const sp = await searchParams
  const where: Prisma.LearnerWhereInput = {
    AND: [
      learnerScope(user),
      sp.year && YEAR_GROUPS.includes(sp.year as YearGroup) ? { yearGroup: sp.year as YearGroup } : {},
      sp.subject && SUBJECTS.includes(sp.subject as Subject) ? { subjects: { has: sp.subject as Subject } } : {},
      sp.status && STATUSES.includes(sp.status as LearnerStatus) ? { status: sp.status as LearnerStatus } : { status: { notIn: ["INACTIVE", "WITHDRAWN"] } },
      sp.q ? { OR: [
        { firstName: { contains: sp.q, mode: "insensitive" } },
        { lastName: { contains: sp.q, mode: "insensitive" } },
        { preferredName: { contains: sp.q, mode: "insensitive" } },
        { school: { contains: sp.q, mode: "insensitive" } },
      ] } : {},
    ],
  }
  const learners = await db.learner.findMany({
    where,
    include: {
      enrolments: { where: { status: { in: ["ACTIVE", "PROPOSED", "PAUSED"] } }, include: { group: { select: { name: true } } } },
      guardians: { where: { effectiveTo: null }, include: { guardian: { select: { id: true, firstName: true, lastName: true } } } },
      evidence: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
    },
    orderBy: [{ yearGroup: "asc" }, { firstName: "asc" }],
    take: 300,
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Learners" description={`${learners.length} learner${learners.length === 1 ? "" : "s"} shown. Placement level and price band are tracked separately — price always follows school year.`} />
      <FilterBar
        searchPlaceholder="Search by name or school"
        selects={[
          { name: "year", label: "Years", options: YEAR_GROUPS.map((y) => ({ value: y, label: YEAR_LABEL[y] })) },
          { name: "subject", label: "Subjects", options: SUBJECTS.map((s) => ({ value: s, label: SUBJECT_LABEL[s] })) },
          { name: "status", label: "Statuses", options: STATUSES.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() })) },
        ]}
      />
      {learners.length === 0 ? <EmptyState icon={<SproutIcon />} title="No learners match" description="Clear filters, or check you're looking at learners in your own groups." /> : (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Learner</TableHead>
                <TableHead>Year</TableHead>
                <TableHead className="hidden md:table-cell">Subjects</TableHead>
                <TableHead className="hidden lg:table-cell">Groups</TableHead>
                <TableHead className="hidden lg:table-cell">Guardians</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Last evidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {learners.map((l) => (
                <TableRow key={l.id} className="relative">
                  <TableCell>
                    <Link href={`/app/learners/${l.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">{l.preferredName || l.firstName} {l.lastName}</Link>
                    {l.school && <div className="text-xs text-muted-foreground">{l.school}</div>}
                  </TableCell>
                  <TableCell>{YEAR_LABEL[l.yearGroup]}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-wrap gap-1">{l.subjects.map((s) => <Badge key={s} variant="secondary" className="font-normal">{SUBJECT_LABEL[s]}</Badge>)}</div>
                  </TableCell>
                  <TableCell className="hidden text-sm lg:table-cell">
                    {l.enrolments.length ? l.enrolments.map((e) => <div key={e.id}>{e.group.name}{e.status !== "ACTIVE" ? <span className="text-muted-foreground"> ({e.status.toLowerCase()})</span> : null}</div>) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="hidden text-sm lg:table-cell">{l.guardians.map((g) => `${g.guardian.firstName} ${g.guardian.lastName}`).join(", ") || "—"}</TableCell>
                  <TableCell><StatusBadge status={l.status} /></TableCell>
                  <TableCell className="hidden text-right text-xs text-muted-foreground sm:table-cell">{l.evidence[0] ? formatDate(l.evidence[0].createdAt) : "None yet"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  )
}
