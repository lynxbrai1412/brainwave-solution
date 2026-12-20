import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { toISODateLondon } from "@/lib/time"
import { learnerScope } from "../_lib"
import { AssessmentForm, type AssessmentFormInitial } from "../_components/assessment-form"

export const metadata = { title: "Record assessment" }

export default async function NewAssessmentPage({ searchParams }: { searchParams: Promise<{ learnerId?: string; correct?: string; type?: string }> }) {
  const user = await requireStaff("OWNER", "INSTRUCTOR")
  const sp = await searchParams
  const [learners, objectives, items] = await Promise.all([
    db.learner.findMany({
      where: { status: { notIn: ["WITHDRAWN", "INACTIVE"] }, ...learnerScope(user) },
      select: { id: true, firstName: true, lastName: true, preferredName: true, yearGroup: true, subjects: true, adjustments: true },
      orderBy: [{ firstName: "asc" }],
    }),
    db.objective.findMany({ select: { code: true, description: true, subject: true, yearGroup: true }, orderBy: { code: "asc" } }),
    db.assessmentItem.findMany({
      where: { approved: true },
      include: { objective: { select: { code: true } } },
      orderBy: { createdAt: "asc" },
    }),
  ])

  let initial: AssessmentFormInitial = {
    learnerId: sp.learnerId && learners.some((l) => l.id === sp.learnerId) ? sp.learnerId : "",
    type: sp.type ?? "FORMATIVE",
    takenAt: toISODateLondon(new Date()),
  }
  let correcting: { id: string; title: string } | null = null
  if (sp.correct) {
    const orig = await db.assessment.findUnique({ where: { id: sp.correct }, include: { responses: true } })
    if (!orig || !learners.some((l) => l.id === orig.learnerId)) notFound()
    correcting = { id: orig.id, title: orig.title }
    initial = {
      learnerId: orig.learnerId,
      type: orig.type,
      subject: orig.subject,
      title: orig.title,
      takenAt: toISODateLondon(orig.takenAt),
      objectiveCodes: orig.objectiveCodes,
      conditions: orig.conditions ?? "",
      observations: orig.observations ?? "",
      barriers: orig.barriers ?? "",
      recommendedLevel: orig.recommendedLevel ?? "",
      responses: orig.responses.map((r) => ({
        itemId: r.itemId,
        response: r.response ?? "",
        notAssessed: r.notAssessed,
        marks: r.marks,
        maxMarks: r.maxMarks,
        prompted: r.prompted,
        note: r.note ?? "",
      })),
      manualScoreNum: orig.responses.length ? null : orig.scoreNum,
      manualScoreDen: orig.responses.length ? null : orig.scoreDen,
      correctionOfId: orig.id,
    }
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="-ml-2"><Link href="/app/assessments"><ArrowLeftIcon /> Assessments</Link></Button>
      <PageHeader
        title={correcting ? `Correct: ${correcting.title}` : "Record an assessment"}
        description={
          correcting
            ? "The original stays in the record unchanged. Your correction is saved as a new version with the reason."
            : "Gentle, low-pressure evidence. Missed or skipped questions are recorded as “not assessed”, never as zero. Results inform — the tutor decides."
        }
      />
      <AssessmentForm
        initial={initial}
        learners={learners.map((l) => ({ id: l.id, name: `${l.preferredName || l.firstName} ${l.lastName}`, yearGroup: l.yearGroup, subjects: l.subjects, adjustments: l.adjustments }))}
        objectives={objectives}
        items={items.map((i) => ({
          id: i.id,
          objectiveCode: i.objective.code,
          prompt: i.prompt,
          expectedAnswers: i.expectedAnswers,
          workedAnswer: i.workedAnswer,
          rubric: i.rubric,
          autoMark: i.autoMark,
        }))}
      />
    </div>
  )
}
