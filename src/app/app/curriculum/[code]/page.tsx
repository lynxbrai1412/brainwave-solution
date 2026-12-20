import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, BookOpenIcon, ClipboardCheckIcon, TriangleAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, hasRole } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { MASTERY_LABEL, MASTERY_ORDER, SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { ObjectiveDialog } from "../_components/objective-dialog"

export default async function ObjectivePage({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const { code } = await params
  const obj = await db.objective.findUnique({
    where: { code: decodeURIComponent(code) },
    include: {
      resources: { include: { resource: true } },
      items: { orderBy: { createdAt: "asc" } },
      mastery: { select: { level: true } },
    },
  })
  if (!obj) notFound()
  const [prereqs, dependents] = await Promise.all([
    db.objective.findMany({ where: { code: { in: obj.prerequisites } }, select: { code: true, description: true, yearGroup: true } }),
    db.objective.findMany({ where: { prerequisites: { has: obj.code } }, select: { code: true, description: true, yearGroup: true } }),
  ])
  const missingPrereqs = obj.prerequisites.filter((c) => !prereqs.some((p) => p.code === c))
  const published = obj.resources.filter((r) => r.resource.status === "PUBLISHED")
  const masteryCounts = MASTERY_ORDER.map((l) => ({ level: l, n: obj.mastery.filter((m) => m.level === l).length }))

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href={`/app/curriculum?year=${obj.yearGroup}&subject=${obj.subject}`}><ArrowLeftIcon /> Curriculum map</Link>
      </Button>
      <PageHeader
        eyebrow={<span className="font-mono">{obj.code}</span>}
        title={obj.description}
        description={`${YEAR_LABEL[obj.yearGroup]} · ${obj.keyStage} · ${SUBJECT_LABEL[obj.subject]} › ${obj.strand} › ${obj.topic}`}
        actions={
          hasRole(user, "OWNER") ? (
            <ObjectiveDialog
              initial={{
                id: obj.id, code: obj.code, yearGroup: obj.yearGroup, subject: obj.subject, strand: obj.strand, topic: obj.topic,
                description: obj.description, difficulty: obj.difficulty, rubric: obj.rubric, prerequisites: obj.prerequisites,
              }}
            />
          ) : undefined
        }
      />

      {published.length === 0 && (
        <Alert>
          <TriangleAlertIcon />
          <AlertTitle>Content gap</AlertTitle>
          <AlertDescription>No published resource is mapped to this objective yet. <Link href={`/app/resources/new?objective=${encodeURIComponent(obj.code)}`} className="font-medium underline">Add a resource</Link>.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">Framework</dt><dd className="font-medium">{obj.framework}</dd></div>
              <div><dt className="text-muted-foreground">Difficulty</dt><dd className="font-medium">{obj.difficulty} of 5</dd></div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Evidence rubric</dt>
                <dd className="mt-0.5 whitespace-pre-line">{obj.rubric || <span className="text-muted-foreground">No rubric recorded. Tutor judgement applies.</span>}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-muted-foreground">Prerequisites</dt>
                <dd className="mt-1 flex flex-wrap gap-2">
                  {prereqs.length === 0 && missingPrereqs.length === 0 && <span className="text-muted-foreground">None</span>}
                  {prereqs.map((p) => (
                    <Link key={p.code} href={`/app/curriculum/${encodeURIComponent(p.code)}`} className="rounded-md border px-2 py-1 text-xs hover:bg-accent">
                      <span className="font-mono">{p.code}</span> · {p.description}
                    </Link>
                  ))}
                  {missingPrereqs.map((c) => <Badge key={c} variant="outline" className="font-mono">{c} (not in catalogue)</Badge>)}
                </dd>
              </div>
              {dependents.length > 0 && (
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">Leads to</dt>
                  <dd className="mt-1 flex flex-wrap gap-2">
                    {dependents.map((p) => (
                      <Link key={p.code} href={`/app/curriculum/${encodeURIComponent(p.code)}`} className="rounded-md border px-2 py-1 text-xs hover:bg-accent">
                        <span className="font-mono">{p.code}</span> · {p.description}
                      </Link>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Learner evidence</CardTitle>
            <CardDescription>Current tutor-reviewed levels across learners</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {masteryCounts.map((m) => (
              <div key={m.level} className="flex items-center justify-between text-sm">
                <StatusBadge status={m.level} label={MASTERY_LABEL[m.level]} />
                <span className="tabular-nums text-muted-foreground">{m.n}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><BookOpenIcon className="size-4" /> Mapped resources</CardTitle>
          </CardHeader>
          <CardContent>
            {obj.resources.length === 0 ? (
              <p className="text-sm text-muted-foreground">No resources mapped.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {obj.resources.map((r) => (
                  <li key={r.resourceId}>
                    <Link href={`/app/resources/${r.resourceId}`} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-accent/40">
                      <span className="min-w-0 text-sm">
                        <span className="font-medium">{r.resource.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {r.resource.type.replace(/_/g, " ").toLowerCase()}
                          {r.pages || r.resource.pageRange ? ` · pages ${r.pages ?? r.resource.pageRange}` : ""}
                          {r.resource.edition ? ` · ${r.resource.edition} edition` : ""}
                        </span>
                      </span>
                      <StatusBadge status={r.resource.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ClipboardCheckIcon className="size-4" /> Assessment items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {obj.items.length === 0 && <p className="text-sm text-muted-foreground">No items yet.</p>}
            {obj.items.map((it) => (
              <div key={it.id} className="space-y-1.5 rounded-lg border p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{it.prompt}</p>
                  <div className="flex shrink-0 gap-1">
                    {it.autoMark && <Badge variant="secondary">Auto-mark</Badge>}
                    <StatusBadge status={it.approved ? "APPROVED" : "DRAFT"} label={it.approved ? "Approved" : "Not approved"} />
                  </div>
                </div>
                {it.workedAnswer && <p className="text-muted-foreground"><span className="font-medium text-foreground">Worked answer:</span> {it.workedAnswer}</p>}
                {it.rubric && <p className="text-xs text-muted-foreground">Rubric: {it.rubric}</p>}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
