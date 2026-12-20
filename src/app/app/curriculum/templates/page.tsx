import Link from "next/link"
import { ArrowLeftIcon, CopyIcon, LayoutTemplateIcon, PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { SUBJECT_LABEL, YEAR_SHORT } from "@/lib/constants"
import { duplicateTemplateAction } from "../actions"

export const metadata = { title: "Lesson templates" }

type Section = { key: string; title: string; minutes: number; notes?: string }

export default async function TemplatesPage() {
  await requireStaff("OWNER", "INSTRUCTOR")
  const templates = await db.lessonTemplate.findMany({ orderBy: [{ status: "asc" }, { title: "asc" }] })
  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href="/app/curriculum"><ArrowLeftIcon /> Curriculum map</Link>
      </Button>
      <PageHeader
        title="Lesson templates"
        description="Editable lesson structures: warm-up, model, guided and independent practice, plenary. Duplicate an approved template to customise it for a group or child."
        actions={<Button size="sm" asChild><Link href="/app/curriculum/templates/new"><PlusIcon /> New template</Link></Button>}
      />
      {templates.length === 0 ? (
        <EmptyState icon={<LayoutTemplateIcon />} title="No templates yet" description="Create your first lesson template." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => {
            const sections = (Array.isArray(t.sections) ? t.sections : []) as Section[]
            const total = sections.reduce((s, x) => s + (Number(x.minutes) || 0), 0)
            return (
              <Card key={t.id} className="gap-3">
                <CardHeader>
                  <CardTitle className="leading-snug">
                    <Link href={`/app/curriculum/templates/${t.id}`} className="hover:underline">{t.title}</Link>
                  </CardTitle>
                  <CardDescription>
                    {SUBJECT_LABEL[t.subject]} · {t.yearGroups.map((y) => YEAR_SHORT[y]).join(", ")} · {t.durationMins} min
                  </CardDescription>
                  <CardAction><StatusBadge status={t.status} /></CardAction>
                </CardHeader>
                <CardContent className="flex-1">
                  <ol className="space-y-1 text-sm">
                    {sections.map((s, i) => (
                      <li key={s.key + i} className="flex justify-between gap-2">
                        <span className="truncate text-muted-foreground">{i + 1}. {s.title}</span>
                        <span className="shrink-0 tabular-nums">{s.minutes}m</span>
                      </li>
                    ))}
                  </ol>
                  {total !== t.durationMins && (
                    <p className="mt-2 text-xs text-warning-foreground dark:text-warning">Sections total {total} min (lesson is {t.durationMins} min).</p>
                  )}
                </CardContent>
                <CardFooter className="gap-2">
                  <Button variant="outline" size="sm" asChild><Link href={`/app/curriculum/templates/${t.id}`}>Edit</Link></Button>
                  <form action={duplicateTemplateAction}>
                    <input type="hidden" name="id" value={t.id} />
                    <Button variant="ghost" size="sm" type="submit"><CopyIcon /> Duplicate</Button>
                  </form>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
