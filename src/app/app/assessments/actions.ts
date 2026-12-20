"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { MASTERY_ORDER, SUBJECTS, YEAR_GROUPS } from "@/lib/constants"
import { formatScore } from "@/lib/format"
import { ASSESSMENT_TYPES } from "./_types"
import { learnerScope } from "./_lib"

const responseSchema = z.object({
  itemId: z.string(),
  response: z.string().max(2000).default(""),
  notAssessed: z.boolean().default(false),
  marks: z.number().min(0).nullable(),
  maxMarks: z.number().min(0.5).max(20).default(1),
  prompted: z.boolean().default(false),
  note: z.string().max(500).optional(),
})

const schema = z.object({
  learnerId: z.string().min(1, "Choose a learner"),
  type: z.enum(ASSESSMENT_TYPES as [string, ...string[]]),
  subject: z.enum(SUBJECTS as [string, ...string[]]),
  title: z.string().trim().min(3, "Give the assessment a title").max(160),
  takenAt: z.string().min(1),
  objectiveCodes: z.array(z.string()).min(1, "Choose at least one objective"),
  conditions: z.string().max(1000).optional(),
  observations: z.string().max(2000).optional(),
  barriers: z.string().max(1000).optional(),
  recommendedLevel: z.enum(["", ...YEAR_GROUPS] as [string, ...string[]]).optional(),
  responses: z.array(responseSchema).default([]),
  manualScoreNum: z.number().int().min(0).nullable().optional(),
  manualScoreDen: z.number().int().min(1).nullable().optional(),
  levels: z.record(z.string(), z.enum(MASTERY_ORDER as [string, ...string[]])),
  independence: z.record(z.string(), z.enum(["", "INDEPENDENT", "PROMPTED", "SUPPORTED"])).default({}),
  correctionOfId: z.string().optional(),
  correctionReason: z.string().max(500).optional(),
})

export type AssessmentInput = z.input<typeof schema>

export async function saveAssessmentAction(input: AssessmentInput): Promise<ActionResult<{ id: string }>> {
  let user
  try {
    user = await assertStaff("OWNER", "INSTRUCTOR")
  } catch (e) {
    return fail(e)
  }
  const parsed = schema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form")
  const d = parsed.data
  if (d.correctionOfId && !d.correctionReason?.trim()) return fail("Give a reason for the correction")

  const learner = await db.learner.findFirst({ where: { id: d.learnerId, ...learnerScope(user) } })
  if (!learner) return fail("Learner not found")

  for (const r of d.responses) {
    if (r.notAssessed) continue
    if (r.marks == null) return fail("Enter marks for every assessed item, or tick “Not assessed”")
    if (r.marks > r.maxMarks) return fail("Marks cannot exceed the maximum for an item")
  }

  const objectives = await db.objective.findMany({ where: { code: { in: d.objectiveCodes } } })
  if (objectives.length !== d.objectiveCodes.length) return fail("One or more objectives were not found")
  const items = d.responses.length
    ? await db.assessmentItem.findMany({ where: { id: { in: d.responses.map((r) => r.itemId) }, approved: true } })
    : []
  if (items.length !== d.responses.length) return fail("Only approved assessment items can be used")

  // Score: not-assessed items are excluded from the denominator (never counted as zero — ASM-04/T07).
  const assessed = d.responses.filter((r) => !r.notAssessed)
  let scoreNum: number | null = null
  let scoreDen: number | null = null
  if (assessed.length) {
    scoreNum = Math.round(assessed.reduce((s, r) => s + (r.marks ?? 0), 0))
    scoreDen = Math.round(assessed.reduce((s, r) => s + r.maxMarks, 0))
  } else if (d.manualScoreNum != null && d.manualScoreDen != null) {
    if (d.manualScoreNum > d.manualScoreDen) return fail("Score cannot exceed the total")
    scoreNum = d.manualScoreNum
    scoreDen = d.manualScoreDen
  }

  const takenAt = new Date(`${d.takenAt}T12:00:00Z`)
  let id: string
  try {
    id = await db.$transaction(async (tx) => {
      if (d.correctionOfId) {
        const orig = await tx.assessment.findUnique({ where: { id: d.correctionOfId } })
        if (!orig || orig.learnerId !== d.learnerId) throw new Error("Original assessment not found for this learner")
      }
      const a = await tx.assessment.create({
        data: {
          learnerId: d.learnerId,
          type: d.type as never,
          subject: d.subject as never,
          title: d.title,
          objectiveCodes: d.objectiveCodes,
          takenAt,
          scoreNum,
          scoreDen,
          conditions: d.conditions || null,
          observations: d.observations || null,
          barriers: d.barriers || null,
          recommendedLevel: d.recommendedLevel ? (d.recommendedLevel as never) : null,
          correctionOfId: d.correctionOfId || null,
          correctionReason: d.correctionReason || null,
          recordedById: user.id,
          responses: {
            create: d.responses.map((r) => ({
              itemId: r.itemId,
              response: r.response || null,
              notAssessed: r.notAssessed,
              marks: r.notAssessed ? null : r.marks,
              maxMarks: r.maxMarks,
              prompted: r.prompted,
              note: r.note || null,
            })),
          },
        },
      })

      // Evidence per objective with the tutor-chosen level; mastery snapshot updated only for assessed levels.
      for (const o of objectives) {
        const level = (d.levels[o.code] ?? "NOT_ASSESSED") as never
        const objItems = items.filter((i) => i.objectiveId === o.id).map((i) => i.id)
        const objResp = d.responses.filter((r) => objItems.includes(r.itemId) && !r.notAssessed)
        const num = objResp.length ? Math.round(objResp.reduce((s, r) => s + (r.marks ?? 0), 0)) : objectives.length === 1 ? scoreNum : null
        const den = objResp.length ? Math.round(objResp.reduce((s, r) => s + r.maxMarks, 0)) : objectives.length === 1 ? scoreDen : null
        const indep = d.independence[o.code] || null
        await tx.evidence.create({
          data: {
            learnerId: d.learnerId,
            objectiveId: o.id,
            level,
            independence: indep,
            scoreNum: num,
            scoreDen: den,
            observation: [d.title, d.observations].filter(Boolean).join(" — ").slice(0, 2000),
            recordedById: user.id,
          },
        })
        if (level !== "NOT_ASSESSED") {
          await tx.learnerObjective.upsert({
            where: { learnerId_objectiveId: { learnerId: d.learnerId, objectiveId: o.id } },
            create: { learnerId: d.learnerId, objectiveId: o.id, level, lastEvidenceAt: takenAt },
            update: { level, lastEvidenceAt: takenAt },
          })
        }
      }
      await audit(
        {
          actor: user,
          action: d.correctionOfId ? "assessment.corrected" : "assessment.recorded",
          entityType: "Assessment",
          entityId: a.id,
          summary: `${d.correctionOfId ? "Correction recorded" : "Assessment recorded"} for ${learner.firstName}: ${d.title} (${formatScore(scoreNum, scoreDen)})${d.correctionReason ? ` — ${d.correctionReason}` : ""}`,
        },
        tx,
      )
      return a.id
    })
  } catch (e) {
    return fail(e)
  }
  revalidatePath("/app/assessments")
  revalidatePath(`/app/learners/${d.learnerId}`)
  return { ok: true, message: d.correctionOfId ? "Correction saved — original kept for history" : "Assessment saved", data: { id } }
}
