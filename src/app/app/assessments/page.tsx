import Link from "next/link"
import { ClipboardCheckIcon, PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SUBJECTS, SUBJECT_LABEL, YEAR_SHORT } from "@/lib/constants"
import { formatDate, formatScore } from "@/lib/format"
import type { Prisma } from "@/generated/prisma/client"
import type { AssessmentType, Subject } from "@/generated/prisma/enums"
import { learnerScope } from "./_lib"
import { ASSESSMENT_TYPES, ASSESSMENT_TYPE_LABEL } from "./_types"
import { AssessmentFilters } from "./_components/assessment-filters"

export const metadata = { title: "Assessments" }

export default async function AssessmentsPage({ searchParams }: { searchParams: Promise<{ learner?: string; subject?: string; type?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const scope = learnerScope(user)
  const where: Prisma.AssessmentWhereInput = {
    learner: scope,
    ...(sp.learner ? { learnerId: sp.learner } : {}),
    ...((SUBJECTS as string[]).includes(sp.subject ?? "") ? { subject: sp.subject as Subject } : {}),
    ...((ASSESSMENT_TYPES as string[]).includes(sp.type ?? "") ? { type: sp.type as AssessmentType } : {}),
  }
  const [assessments, learners, corrected] = await Promise.all([
    db.assessment.findMany({ where, include: { learner: true }, orderBy: { takenAt: "desc" }, take: 200 }),
    db.learner.findMany({ where: scope, select: { id: true, firstName: true, lastName: true, preferredName: true }, orderBy: { firstName: "asc" } }),
    db.assessment.findMany({ where: { correctionOfId: { not: null } }, select: { correctionOfId: true } }),
  ])
  const supersededIds = new Set(corrected.map((c) => c.correctionOfId))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assessments"
        description="Baselines, formative checks and term reviews. Each score keeps its own denominator and conditions — unrelated tests are never averaged."
        actions={<Button size="sm" asChild><Link href={`/app/assessments/new${sp.learner ? `?learnerId=${sp.learner}` : ""}`}><PlusIcon /> Record assessment</Link></Button>}
      />
      <AssessmentFilters
        learners={learners.map((l) => ({ id: l.id, name: `${l.preferredName || l.firstName} ${l.lastName}` }))}
        current={sp}
        types={ASSESSMENT_TYPES.map((t) => ({ value: t, label: ASSESSMENT_TYPE_LABEL[t] }))}
      />
      {assessments.length === 0 ? (
        <EmptyState icon={<ClipboardCheckIcon />} title="No assessments recorded" description="Record a gentle baseline after a trial, or a quick exit ticket after a lesson." action={<Button size="sm" asChild><Link href="/app/assessments/new">Record assessment</Link></Button>} />
      ) : (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>Assessment</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead>Record</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assessments.map((a) => (
                <TableRow key={a.id} className={supersededIds.has(a.id) ? "opacity-60" : undefined}>
                  <TableCell className="whitespace-nowrap">{formatDate(a.takenAt)}</TableCell>
                  <TableCell>
                    <Link href={`/app/learners/${a.learnerId}`} className="hover:underline">{a.learner.preferredName || a.learner.firstName} {a.learner.lastName}</Link>
                    <span className="ml-1 text-xs text-muted-foreground">{YEAR_SHORT[a.learner.yearGroup]}</span>
                  </TableCell>
                  <TableCell>
                    <Link href={`/app/assessments/${a.id}`} className="font-medium hover:underline">{a.title}</Link>
                    <div className="text-xs text-muted-foreground">{SUBJECT_LABEL[a.subject]} · <span className="font-mono">{a.objectiveCodes.join(", ")}</span></div>
                  </TableCell>
                  <TableCell>{ASSESSMENT_TYPE_LABEL[a.type]}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatScore(a.scoreNum, a.scoreDen)}</TableCell>
                  <TableCell>
                    {supersededIds.has(a.id) ? <StatusBadge status="SUPERSEDED" /> : a.correctionOfId ? <StatusBadge status="APPROVED" label="Correction" tone="info" /> : <StatusBadge status="ACTIVE" label="Current" tone="success" />}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
