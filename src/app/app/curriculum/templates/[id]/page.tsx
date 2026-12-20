import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { TemplateEditor, type EditorTemplate } from "../../_components/template-editor"

const DEFAULT_SECTIONS = [
  { key: "welcome", title: "Welcome, settle, register", minutes: 5, notes: "" },
  { key: "retrieval", title: "Retrieval / fluency", minutes: 7, notes: "" },
  { key: "model", title: "I do: model and worked example", minutes: 10, notes: "" },
  { key: "guided", title: "We do: guided practice", minutes: 13, notes: "" },
  { key: "independent", title: "You do: workbook exercises", minutes: 15, notes: "" },
  { key: "review", title: "Review / exit question", minutes: 7, notes: "" },
  { key: "packaway", title: "Pack away and collection", minutes: 3, notes: "" },
]

export default async function TemplateEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("OWNER", "INSTRUCTOR")
  const { id } = await params
  let initial: EditorTemplate
  if (id === "new") {
    initial = { title: "", subject: "MATHS", yearGroups: ["Y3"], durationMins: 60, objectiveCodes: [], sections: DEFAULT_SECTIONS, status: "DRAFT" }
  } else {
    const t = await db.lessonTemplate.findUnique({ where: { id } })
    if (!t) notFound()
    initial = {
      id: t.id,
      title: t.title,
      subject: t.subject,
      yearGroups: t.yearGroups,
      durationMins: t.durationMins,
      objectiveCodes: t.objectiveCodes,
      sections: ((Array.isArray(t.sections) ? t.sections : []) as EditorTemplate["sections"]).map((s) => ({ ...s, notes: s.notes ?? "" })),
      status: t.status,
    }
  }
  const objectives = await db.objective.findMany({ select: { code: true, description: true }, orderBy: { code: "asc" } })
  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href="/app/curriculum/templates"><ArrowLeftIcon /> Lesson templates</Link>
      </Button>
      <PageHeader title={id === "new" ? "New lesson template" : "Edit lesson template"} description="Order the sections, set timings and add teaching notes. Reception templates should stay short, oral and practical." />
      <TemplateEditor initial={initial} objectives={objectives} />
    </div>
  )
}
