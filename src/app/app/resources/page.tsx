import Link from "next/link"
import { BookOpenIcon, LayoutGridIcon, ListIcon, PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SUBJECT_LABEL, YEAR_GROUPS, YEAR_SHORT, SUBJECTS } from "@/lib/constants"
import type { Prisma } from "@/generated/prisma/client"
import type { ResourceStatus, ResourceType, Subject, YearGroup } from "@/generated/prisma/enums"
import { LEVELS, LICENCES, RESOURCE_STATUSES, RESOURCE_TYPES, RESOURCE_TYPE_LABEL, parseResourceQuery } from "./_lib"
import { ResourceFilters } from "./_components/resource-filters"

export const metadata = { title: "Resources" }

type SP = { q?: string; subject?: string; year?: string; objective?: string; level?: string; type?: string; max?: string; status?: string; licence?: string; view?: string }

export default async function ResourcesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const parsed = parseResourceQuery(sp.q ?? "")
  const subject = (SUBJECTS as string[]).includes(sp.subject ?? "") ? (sp.subject as Subject) : parsed.subject
  const year = (YEAR_GROUPS as string[]).includes(sp.year ?? "") ? (sp.year as YearGroup) : parsed.year
  const level = (LEVELS as readonly string[]).includes(sp.level ?? "") ? sp.level : parsed.level
  const type = (RESOURCE_TYPES as string[]).includes(sp.type ?? "") ? (sp.type as ResourceType) : undefined
  const status = (RESOURCE_STATUSES as string[]).includes(sp.status ?? "") ? (sp.status as ResourceStatus) : sp.status === "all" ? "all" : undefined
  const licence = (LICENCES as readonly string[]).includes(sp.licence ?? "") ? sp.licence : undefined
  const max = sp.max ? Number(sp.max) : parsed.maxDuration
  const objective = sp.objective?.trim().toUpperCase()

  const and: Prisma.ResourceWhereInput[] = []
  if (subject) and.push({ subject })
  if (year) and.push({ yearGroups: { has: year } })
  if (level) and.push({ level })
  if (type) and.push({ type })
  if (licence) and.push({ licence })
  if (max && Number.isFinite(max)) and.push({ OR: [{ durationMins: { lte: max } }, { durationMins: null }] })
  if (status && status !== "all") and.push({ status })
  else if (!status) and.push({ status: { not: "RETIRED" } })
  if (objective) and.push({ objectives: { some: { objective: { code: { contains: objective } } } } })
  for (const term of parsed.terms) {
    and.push({
      OR: [
        { title: { contains: term, mode: "insensitive" } },
        { description: { contains: term, mode: "insensitive" } },
        { publisher: { contains: term, mode: "insensitive" } },
        { objectives: { some: { objective: { OR: [
          { description: { contains: term, mode: "insensitive" } },
          { strand: { contains: term, mode: "insensitive" } },
          { topic: { contains: term, mode: "insensitive" } },
          { code: { contains: term, mode: "insensitive" } },
        ] } } } },
      ],
    })
  }

  const resources = await db.resource.findMany({
    where: { AND: and },
    include: { objectives: { include: { objective: { select: { code: true } } } } },
    orderBy: [{ status: "asc" }, { title: "asc" }],
    take: 200,
  })
  const view = sp.view === "table" ? "table" : "cards"
  const viewHref = (v: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, val]) => val) as [string, string][])
    p.set("view", v)
    return `/app/resources?${p.toString()}`
  }
  const interpreted = [
    parsed.year && !sp.year ? YEAR_SHORT[parsed.year] : null,
    parsed.subject && !sp.subject ? SUBJECT_LABEL[parsed.subject] : null,
    parsed.level && !sp.level ? parsed.level.toLowerCase() : null,
    parsed.maxDuration && !sp.max ? `≤ ${parsed.maxDuration} min` : null,
    ...parsed.terms.map((t) => `“${t}”`),
  ].filter(Boolean)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resource library"
        description="Structured, licence-aware catalogue of workbooks, worksheets, decodable texts and practice — mapped to objectives."
        actions={<Button size="sm" asChild><Link href="/app/resources/new"><PlusIcon /> New resource</Link></Button>}
      />
      <ResourceFilters current={sp} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="text-muted-foreground">
          {resources.length} resource{resources.length === 1 ? "" : "s"}
          {!status && " (retired hidden)"}
          {interpreted.length > 0 && <> · searching {interpreted.join(", ")}</>}
        </p>
        <div className="flex gap-1" role="group" aria-label="View">
          <Button size="icon-sm" variant={view === "cards" ? "secondary" : "ghost"} asChild aria-label="Card view"><Link href={viewHref("cards")}><LayoutGridIcon /></Link></Button>
          <Button size="icon-sm" variant={view === "table" ? "secondary" : "ghost"} asChild aria-label="Table view"><Link href={viewHref("table")}><ListIcon /></Link></Button>
        </div>
      </div>

      {resources.length === 0 ? (
        <EmptyState icon={<BookOpenIcon />} title="No resources match" description="Try removing a filter, or add a new resource for this gap." action={<Button size="sm" asChild><Link href="/app/resources/new">Add resource</Link></Button>} />
      ) : view === "table" ? (
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Subject · Years</TableHead>
                <TableHead>Level</TableHead>
                <TableHead className="text-right">Mins</TableHead>
                <TableHead>Licence</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resources.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="max-w-xs">
                    <Link href={`/app/resources/${r.id}`} className="font-medium hover:underline">{r.title}</Link>
                    <div className="truncate font-mono text-xs text-muted-foreground">{r.objectives.map((o) => o.objective.code).join(", ")}</div>
                  </TableCell>
                  <TableCell>{RESOURCE_TYPE_LABEL[r.type]}</TableCell>
                  <TableCell>{SUBJECT_LABEL[r.subject]} · {r.yearGroups.map((y) => YEAR_SHORT[y]).join(", ")}</TableCell>
                  <TableCell>{r.level ? r.level.charAt(0) + r.level.slice(1).toLowerCase() : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.durationMins ?? "—"}</TableCell>
                  <TableCell>{r.licence ?? "—"}</TableCell>
                  <TableCell><StatusBadge status={r.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {resources.map((r) => (
            <Card key={r.id} className="gap-3">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="leading-snug"><Link href={`/app/resources/${r.id}`} className="hover:underline">{r.title}</Link></CardTitle>
                  <StatusBadge status={r.status} />
                </div>
                <CardDescription>{RESOURCE_TYPE_LABEL[r.type]} · {SUBJECT_LABEL[r.subject]} · {r.yearGroups.map((y) => YEAR_SHORT[y]).join(", ")}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {r.level && <Badge variant="secondary">{r.level.charAt(0) + r.level.slice(1).toLowerCase()}</Badge>}
                  {r.durationMins && <Badge variant="outline">{r.durationMins} min</Badge>}
                  {r.licence && <Badge variant="outline">{r.licence.toLowerCase()}</Badge>}
                  {r.edition && <Badge variant="outline">{r.edition} ed.</Badge>}
                </div>
                <p className="font-mono text-xs text-muted-foreground">{r.objectives.map((o) => o.objective.code).join(" · ") || "No objectives mapped"}</p>
              </CardContent>
              <CardFooter className="text-xs text-muted-foreground">v{r.version}{r.pageRange ? ` · pages ${r.pageRange}` : ""}</CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
