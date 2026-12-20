import Link from "next/link"
import { LayoutTemplateIcon, MapIcon, TriangleAlertIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff, hasRole } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { EmptyState } from "@/components/app/empty"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { KEY_STAGE, SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL, YEAR_SHORT } from "@/lib/constants"
import type { Prisma } from "@/generated/prisma/client"
import type { Subject, YearGroup } from "@/generated/prisma/enums"
import { cn } from "@/lib/utils"
import { SearchBox } from "./_components/filters"
import { ObjectiveDialog } from "./_components/objective-dialog"

export const metadata = { title: "Curriculum" }

export default async function CurriculumPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; subject?: string; q?: string; gaps?: string }>
}) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const q = sp.q?.trim()
  const year = (YEAR_GROUPS as string[]).includes(sp.year ?? "") ? (sp.year as YearGroup) : q ? undefined : "Y3"
  const subject = (SUBJECTS as string[]).includes(sp.subject ?? "") ? (sp.subject as Subject) : undefined
  const gapsOnly = sp.gaps === "1"

  const where: Prisma.ObjectiveWhereInput = {
    ...(year ? { yearGroup: year } : {}),
    ...(subject ? { subject } : {}),
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            { strand: { contains: q, mode: "insensitive" } },
            { topic: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  }
  const [objectives, counts] = await Promise.all([
    db.objective.findMany({
      where,
      include: {
        resources: { include: { resource: { select: { status: true } } } },
        _count: { select: { items: true, mastery: true } },
      },
      orderBy: [{ yearGroup: "asc" }, { subject: "asc" }, { strand: "asc" }, { code: "asc" }],
    }),
    db.objective.groupBy({ by: ["yearGroup"], _count: true }),
  ])
  const withGap = objectives.map((o) => ({
    ...o,
    gap: !o.resources.some((r) => r.resource.status === "PUBLISHED"),
  }))
  const shown = gapsOnly ? withGap.filter((o) => o.gap) : withGap
  const gapCount = withGap.filter((o) => o.gap).length
  const countByYear = Object.fromEntries(counts.map((c) => [c.yearGroup, c._count]))

  const bySubject = new Map<Subject, Map<string, typeof shown>>()
  for (const o of shown) {
    const strands = bySubject.get(o.subject) ?? new Map()
    const arr = strands.get(o.strand) ?? []
    arr.push(o)
    strands.set(o.strand, arr)
    bySubject.set(o.subject, strands)
  }

  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const merged = { year: sp.year, subject: sp.subject, q: sp.q, gaps: sp.gaps, ...patch }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v)
    return `/app/curriculum?${p.toString()}`
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Curriculum map"
        description="Granular objectives aligned to EYFS and the national curriculum for England — a reference for supplementary tuition, not a school curriculum replacement."
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/app/curriculum/templates"><LayoutTemplateIcon /> Lesson templates</Link>
            </Button>
            {hasRole(user, "OWNER") && <ObjectiveDialog />}
          </>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Year group" className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {YEAR_GROUPS.map((y) => (
            <Link
              key={y}
              href={href({ year: y })}
              aria-current={year === y ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                year === y && "bg-background text-foreground shadow-sm",
              )}
            >
              {YEAR_SHORT[y]} <span className="ml-0.5 text-xs tabular-nums opacity-60">{countByYear[y] ?? 0}</span>
            </Link>
          ))}
          <Link
            href={href({ year: undefined })}
            className={cn("rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground", !year && "bg-background text-foreground shadow-sm")}
          >
            All
          </Link>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox placeholder="Search code, skill or strand…" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Subject:</span>
        <Button size="xs" variant={!subject ? "secondary" : "ghost"} asChild><Link href={href({ subject: undefined })}>All</Link></Button>
        {SUBJECTS.map((s) => (
          <Button key={s} size="xs" variant={subject === s ? "secondary" : "ghost"} asChild>
            <Link href={href({ subject: s })}>{SUBJECT_LABEL[s]}</Link>
          </Button>
        ))}
        <span className="mx-2 h-4 w-px bg-border" />
        <Button size="xs" variant={gapsOnly ? "secondary" : "ghost"} asChild>
          <Link href={href({ gaps: gapsOnly ? undefined : "1" })}>
            <TriangleAlertIcon /> Content gaps ({gapCount})
          </Link>
        </Button>
        {year && <Badge variant="outline" className="ml-auto">{KEY_STAGE[year]} · {YEAR_LABEL[year]}</Badge>}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon={<MapIcon />} title="No objectives match" description="Try another year, subject or search term." />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {[...bySubject.entries()].map(([subj, strands]) => (
            <Card key={subj} className="gap-3">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  {SUBJECT_LABEL[subj]}
                  <span className="text-xs font-normal text-muted-foreground">
                    {[...strands.values()].reduce((s, a) => s + a.length, 0)} objectives
                  </span>
                </CardTitle>
                <CardDescription>Grouped by strand</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {[...strands.entries()].map(([strand, objs]) => (
                  <div key={strand} className="space-y-1.5">
                    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{strand}</h3>
                    <ul className="divide-y rounded-lg border">
                      {objs.map((o) => (
                        <li key={o.id}>
                          <Link
                            href={`/app/curriculum/${encodeURIComponent(o.code)}`}
                            className="flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none"
                          >
                            <code className="mt-0.5 shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[0.7rem]">{o.code}</code>
                            <span className="min-w-0 flex-1 text-sm">
                              {o.description}
                              <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                                <span>{o.topic}</span>
                                {!year && <span>{YEAR_LABEL[o.yearGroup]}</span>}
                                <span>{o.resources.length} resource{o.resources.length === 1 ? "" : "s"}</span>
                                {o._count.items > 0 && <span>{o._count.items} item{o._count.items === 1 ? "" : "s"}</span>}
                                {o.prerequisites.length > 0 && <span>{o.prerequisites.length} prerequisite{o.prerequisites.length === 1 ? "" : "s"}</span>}
                              </span>
                            </span>
                            {o.gap && (
                              <Badge variant="outline" className="shrink-0 border-warning/40 bg-warning/15 text-warning-foreground dark:text-warning">
                                Content gap
                              </Badge>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
