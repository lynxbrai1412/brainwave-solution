import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, HistoryIcon, PencilLineIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime, formatScore } from "@/lib/format"
import { learnerScope } from "../_lib"
import { ASSESSMENT_TYPE_LABEL } from "../_types"

export default async function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const a = await db.assessment.findFirst({
    where: { id, learner: learnerScope(user) },
    include: { learner: true, responses: { include: { item: { include: { objective: { select: { code: true } } } } } } },
  })
  if (!a) notFound()
  const [original, corrections, objectives, recorder] = await Promise.all([
    a.correctionOfId ? db.assessment.findUnique({ where: { id: a.correctionOfId }, select: { id: true, title: true, takenAt: true, scoreNum: true, scoreDen: true } }) : null,
    db.assessment.findMany({ where: { correctionOfId: a.id }, select: { id: true, createdAt: true, correctionReason: true, scoreNum: true, scoreDen: true } }),
    db.objective.findMany({ where: { code: { in: a.objectiveCodes } }, select: { code: true, description: true } }),
    a.recordedById ? db.user.findUnique({ where: { id: a.recordedById }, select: { name: true } }) : null,
  ])
  const notAssessed = a.responses.filter((r) => r.notAssessed).length
  const name = `${a.learner.preferredName || a.learner.firstName} ${a.learner.lastName}`

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/assessments"><ArrowLeftIcon /> Assessments</Link></Button>
      <PageHeader
        eyebrow={`${ASSESSMENT_TYPE_LABEL[a.type]} · ${SUBJECT_LABEL[a.subject]}`}
        title={a.title}
        description={<>{" "}<Link href={`/app/learners/${a.learnerId}`} className="underline-offset-4 hover:underline">{name}</Link> · {YEAR_LABEL[a.learner.yearGroup]} · {formatDate(a.takenAt)}{recorder ? ` · recorded by ${recorder.name}` : ""}</>}
        actions={
          corrections.length === 0 ? (
            <Button variant="outline" size="sm" asChild><Link href={`/app/assessments/new?correct=${a.id}`}><PencilLineIcon /> Correct this assessment</Link></Button>
          ) : undefined
        }
      />

      {corrections.length > 0 && (
        <Alert>
          <HistoryIcon />
          <AlertTitle>Superseded by a correction</AlertTitle>
          <AlertDescription>
            {corrections.map((c) => (
              <span key={c.id} className="block">
                <Link href={`/app/assessments/${c.id}`} className="font-medium underline">Corrected {formatDateTime(c.createdAt)}</Link> — {c.correctionReason} ({formatScore(c.scoreNum, c.scoreDen)})
              </span>
            ))}
          </AlertDescription>
        </Alert>
      )}
      {original && (
        <Alert>
          <HistoryIcon />
          <AlertTitle>This is a correction</AlertTitle>
          <AlertDescription>
            Reason: {a.correctionReason}. Original: <Link href={`/app/assessments/${original.id}`} className="font-medium underline">{original.title}</Link> ({formatScore(original.scoreNum, original.scoreDen)}) — kept for history.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="gap-2">
          <CardHeader><CardDescription>Score</CardDescription></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">{formatScore(a.scoreNum, a.scoreDen)}</p>
            {notAssessed > 0 && <p className="text-xs text-muted-foreground">{notAssessed} item(s) not assessed — excluded, not zero</p>}
          </CardContent>
        </Card>
        <Card className="gap-2">
          <CardHeader><CardDescription>Conditions</CardDescription></CardHeader>
          <CardContent><p className="text-sm">{a.conditions || "Standard conditions"}</p></CardContent>
        </Card>
        <Card className="gap-2">
          <CardHeader><CardDescription>Recommended working level</CardDescription></CardHeader>
          <CardContent>
            <p className="text-sm font-medium">{a.recommendedLevel ? YEAR_LABEL[a.recommendedLevel] : "None recorded"}</p>
            {a.recommendedLevel && (
              <p className="mt-1 text-xs text-muted-foreground">
                A recommendation only — the tutor decides placement with the family. Price band stays {YEAR_LABEL[a.learner.yearGroup]}.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Objectives</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {objectives.map((o) => (
            <Link key={o.code} href={`/app/curriculum/${encodeURIComponent(o.code)}`} className="rounded-md border px-2 py-1 text-xs hover:bg-accent">
              <span className="font-mono">{o.code}</span> · {o.description}
            </Link>
          ))}
        </CardContent>
      </Card>

      {a.responses.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Responses</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Response</TableHead>
                  <TableHead className="text-right">Marks</TableHead>
                  <TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {a.responses.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-xs whitespace-normal">
                      <span className="font-mono text-xs text-muted-foreground">{r.item.objective.code}</span>
                      <p>{r.item.prompt}</p>
                    </TableCell>
                    <TableCell className="whitespace-normal">{r.notAssessed ? <StatusBadge status="NOT_ASSESSED" /> : r.response || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.notAssessed ? "—" : `${r.marks ?? 0}/${r.maxMarks}`}</TableCell>
                    <TableCell className="space-x-1">
                      {r.prompted && <Badge variant="outline">Prompted</Badge>}
                      {r.note && <span className="text-xs">{r.note}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Observations</CardTitle></CardHeader>
          <CardContent><p className="text-sm whitespace-pre-line">{a.observations || <span className="text-muted-foreground">None recorded</span>}</p></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Barriers</CardTitle></CardHeader>
          <CardContent><p className="text-sm whitespace-pre-line">{a.barriers || <span className="text-muted-foreground">None recorded</span>}</p></CardContent>
        </Card>
      </div>
    </div>
  )
}
