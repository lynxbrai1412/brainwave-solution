import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon, ExternalLinkIcon, PencilIcon, PrinterIcon, ShieldAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { SUBJECT_LABEL, YEAR_LABEL } from "@/lib/constants"
import { formatDate, formatDateTime } from "@/lib/format"
import { NEXT_STATUS, PRINTABLE_LICENCES, RESOURCE_TYPE_LABEL } from "../_lib"
import { MapObjectiveForm, TransitionButtons, UnmapButton } from "../_components/resource-actions"

export default async function ResourcePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  const r = await db.resource.findUnique({
    where: { id },
    include: { objectives: { include: { objective: true }, orderBy: { objective: { code: "asc" } } } },
  })
  if (!r) notFound()
  const [codes, history] = await Promise.all([
    db.objective.findMany({ where: { subject: r.subject }, select: { code: true, description: true }, orderBy: { code: "asc" } }),
    db.auditEvent.findMany({ where: { entityType: "Resource", entityId: r.id }, orderBy: { createdAt: "desc" }, take: 10, include: { actor: { select: { name: true } } } }),
  ])
  const expired = r.licenceExpiry && r.licenceExpiry < new Date()
  const printable = PRINTABLE_LICENCES.includes(r.licence ?? "")

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/resources"><ArrowLeftIcon /> Resource library</Link></Button>
      <PageHeader
        eyebrow={`${RESOURCE_TYPE_LABEL[r.type]} · version ${r.version}`}
        title={r.title}
        description={`${SUBJECT_LABEL[r.subject]} · ${r.yearGroups.map((y) => YEAR_LABEL[y]).join(", ")}`}
        actions={
          <>
            <StatusBadge status={r.status} className="mr-1" />
            {printable ? (
              <Button variant="outline" size="sm" asChild><Link href={`/app/resources/${r.id}/print`}><PrinterIcon /> Print</Link></Button>
            ) : (
              <Button variant="outline" size="sm" disabled title="Printing restricted by licence"><PrinterIcon /> Print restricted</Button>
            )}
            <Button variant="outline" size="sm" asChild><Link href={`/app/resources/${r.id}/edit`}><PencilIcon /> Edit</Link></Button>
          </>
        }
      />

      {r.status === "RETIRED" && (
        <Alert><AlertTitle>Retired</AlertTitle><AlertDescription>This resource cannot be selected for new lessons. Historic references remain valid.</AlertDescription></Alert>
      )}
      {expired && (
        <Alert variant="destructive"><ShieldAlertIcon /><AlertTitle>Licence expired</AlertTitle><AlertDescription>The licence expired on {formatDate(r.licenceExpiry!)}. Do not use until renewed.</AlertDescription></Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Lifecycle</CardTitle>
          <CardDescription>Draft → Review → Approved → Published → Retired</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Lifecycle stage">
            {(["DRAFT", "REVIEW", "APPROVED", "PUBLISHED", "RETIRED"] as const).map((s, i) => (
              <li key={s} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-muted-foreground">›</span>}
                <span className={s === r.status ? "rounded-md bg-primary px-2 py-0.5 font-medium text-primary-foreground" : "text-muted-foreground"}>
                  {s.charAt(0) + s.slice(1).toLowerCase()}
                </span>
              </li>
            ))}
          </ol>
          <div className="ml-auto"><TransitionButtons id={r.id} next={NEXT_STATUS[r.status]} /></div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Content preview</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {r.description && <p className="text-sm text-muted-foreground">{r.description}</p>}
            {r.content ? (
              <pre className="rounded-lg border bg-muted/40 p-4 font-sans text-sm whitespace-pre-wrap">{r.content}</pre>
            ) : (
              <p className="text-sm text-muted-foreground">No inline content — this resource refers to a physical or licensed item.</p>
            )}
            {r.answerKey && (
              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button variant="outline" size="sm">Show answer key (staff only)</Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <pre className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-4 font-sans text-sm whitespace-pre-wrap">{r.answerKey}</pre>
                </CollapsibleContent>
              </Collapsible>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Source &amp; licence</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <div><dt className="text-muted-foreground">Licence</dt><dd className="font-medium">{r.licence ?? "Not recorded"}</dd></div>
              <div><dt className="text-muted-foreground">Allowed uses</dt><dd>{r.allowedUses ?? "—"}</dd></div>
              <div><dt className="text-muted-foreground">Licence expiry</dt><dd>{r.licenceExpiry ? formatDate(r.licenceExpiry) : "None"}</dd></div>
              <div><dt className="text-muted-foreground">Publisher</dt><dd>{r.publisher ?? "—"}</dd></div>
              <div className="grid grid-cols-2 gap-2">
                <div><dt className="text-muted-foreground">Edition</dt><dd>{r.edition ?? "—"}</dd></div>
                <div><dt className="text-muted-foreground">Pages</dt><dd>{r.pageRange ?? "—"}</dd></div>
              </div>
              <div><dt className="text-muted-foreground">ISBN</dt><dd className="font-mono">{r.isbn ?? "—"}</dd></div>
              <div className="flex flex-wrap gap-1.5">
                {r.level && <Badge variant="secondary">{r.level.charAt(0) + r.level.slice(1).toLowerCase()}</Badge>}
                {r.durationMins && <Badge variant="outline">{r.durationMins} min</Badge>}
                <Badge variant="outline">{r.format.toLowerCase()}</Badge>
              </div>
              {r.url && (
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
                  Licensed source <ExternalLinkIcon className="size-3" />
                </a>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Objectives</CardTitle>
            <CardDescription>Which skills this resource evidences, with workbook pages where relevant.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {r.objectives.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not mapped to any objective yet.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {r.objectives.map((o) => (
                  <li key={o.objectiveId} className="flex items-center gap-3 px-3 py-2">
                    <Link href={`/app/curriculum/${encodeURIComponent(o.objective.code)}`} className="min-w-0 flex-1 text-sm hover:underline">
                      <span className="font-mono text-xs">{o.objective.code}</span> · {o.objective.description}
                      {o.pages && <span className="text-muted-foreground"> · pages {o.pages}</span>}
                    </Link>
                    <UnmapButton resourceId={r.id} objectiveId={o.objectiveId} code={o.objective.code} />
                  </li>
                ))}
              </ul>
            )}
            <MapObjectiveForm resourceId={r.id} codes={codes} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>History</CardTitle></CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recorded changes.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {history.map((h) => (
                  <li key={h.id}>
                    <p>{h.summary}</p>
                    <p className="text-xs text-muted-foreground">{h.actor?.name ?? "System"} · {formatDateTime(h.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
