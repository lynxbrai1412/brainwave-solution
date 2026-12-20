"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { KEY_STAGE, SUBJECTS, YEAR_GROUPS } from "@/lib/constants"

const objectiveSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(3, "Enter a code such as M-Y3-FR-02").max(30).regex(/^[A-Z0-9-]+$/, "Use capitals, numbers and hyphens only"),
  yearGroup: z.enum(YEAR_GROUPS as [string, ...string[]]),
  subject: z.enum(SUBJECTS as [string, ...string[]]),
  strand: z.string().trim().min(1, "Required").max(80),
  topic: z.string().trim().min(1, "Required").max(80),
  description: z.string().trim().min(5, "Describe the objective").max(400),
  difficulty: z.coerce.number().int().min(1).max(5),
  rubric: z.string().trim().max(1000).optional(),
  prerequisites: z.string().optional(),
})

export async function saveObjectiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let user
  try {
    user = await assertStaff("OWNER")
  } catch (e) {
    return fail(e)
  }
  const parsed = objectiveSchema.safeParse(Object.fromEntries(fd))
  if (!parsed.success) return fail("Check the highlighted fields", z.flattenError(parsed.error).fieldErrors)
  const d = parsed.data
  const prerequisites = (d.prerequisites ?? "")
    .split(/[\s,]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
  if (prerequisites.includes(d.code)) return fail("An objective cannot be its own prerequisite")
  const data = {
    code: d.code,
    yearGroup: d.yearGroup as never,
    subject: d.subject as never,
    keyStage: KEY_STAGE[d.yearGroup as keyof typeof KEY_STAGE],
    strand: d.strand,
    topic: d.topic,
    description: d.description,
    difficulty: d.difficulty,
    rubric: d.rubric || null,
    prerequisites,
  }
  try {
    const dup = await db.objective.findUnique({ where: { code: d.code } })
    if (dup && dup.id !== d.id) return fail("That code is already used", { code: ["That code is already used"] })
    const obj = d.id
      ? await db.objective.update({ where: { id: d.id }, data })
      : await db.objective.create({ data })
    await audit({ actor: user, action: d.id ? "curriculum.objective_updated" : "curriculum.objective_created", entityType: "Objective", entityId: obj.id, summary: `${d.id ? "Updated" : "Created"} objective ${obj.code}` })
    revalidatePath("/app/curriculum")
    return { ok: true, message: d.id ? "Objective updated" : "Objective added", data: { code: obj.code } }
  } catch (e) {
    return fail(e)
  }
}

const sectionSchema = z.object({
  key: z.string().min(1),
  title: z.string().trim().min(1, "Each section needs a title").max(120),
  minutes: z.coerce.number().int().min(0).max(120),
  notes: z.string().max(500).optional().default(""),
})

const templateSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(3, "Give the template a title").max(120),
  subject: z.enum(SUBJECTS as [string, ...string[]]),
  yearGroups: z.array(z.enum(YEAR_GROUPS as [string, ...string[]])).min(1, "Choose at least one year"),
  durationMins: z.coerce.number().int().min(15).max(120),
  objectiveCodes: z.array(z.string()).default([]),
  sections: z.array(sectionSchema).min(1, "Add at least one section"),
  status: z.enum(["DRAFT", "REVIEW", "APPROVED", "PUBLISHED", "RETIRED"]).default("APPROVED"),
})

export type TemplateInput = z.input<typeof templateSchema>

export async function saveTemplateAction(input: TemplateInput): Promise<ActionResult<{ id: string }>> {
  let user
  try {
    user = await assertStaff("OWNER", "INSTRUCTOR")
  } catch (e) {
    return fail(e)
  }
  const parsed = templateSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the template")
  const d = parsed.data
  const data = {
    title: d.title,
    subject: d.subject as never,
    yearGroups: d.yearGroups as never,
    durationMins: d.durationMins,
    objectiveCodes: d.objectiveCodes,
    sections: d.sections,
    status: d.status as never,
  }
  try {
    const t = d.id
      ? await db.lessonTemplate.update({ where: { id: d.id }, data })
      : await db.lessonTemplate.create({ data: { ...data, resourceIds: [] } })
    await audit({ actor: user, action: d.id ? "template.updated" : "template.created", entityType: "LessonTemplate", entityId: t.id, summary: `${d.id ? "Updated" : "Created"} lesson template "${t.title}"` })
    revalidatePath("/app/curriculum/templates")
    return { ok: true, message: "Template saved", data: { id: t.id } }
  } catch (e) {
    return fail(e)
  }
}

export async function duplicateTemplateAction(fd: FormData) {
  const user = await assertStaff("OWNER", "INSTRUCTOR")
  const id = String(fd.get("id") ?? "")
  const src = await db.lessonTemplate.findUniqueOrThrow({ where: { id } })
  const copy = await db.lessonTemplate.create({
    data: {
      title: `${src.title} (copy)`,
      subject: src.subject,
      yearGroups: src.yearGroups,
      durationMins: src.durationMins,
      sections: src.sections ?? [],
      objectiveCodes: src.objectiveCodes,
      resourceIds: src.resourceIds,
      status: "DRAFT",
    },
  })
  await audit({ actor: user, action: "template.duplicated", entityType: "LessonTemplate", entityId: copy.id, summary: `Duplicated "${src.title}"` })
  redirect(`/app/curriculum/templates/${copy.id}`)
}
