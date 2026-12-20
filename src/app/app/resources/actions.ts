"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { SUBJECTS, YEAR_GROUPS } from "@/lib/constants"
import type { ResourceStatus } from "@/generated/prisma/enums"
import { NEXT_STATUS, RESOURCE_TYPES, LEVELS, LICENCES } from "./_lib"

const opt = (s: z.ZodString) => s.optional().transform((v) => (v && v.trim() ? v.trim() : null))

const resourceSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(3, "Give the resource a title").max(160),
  type: z.enum(RESOURCE_TYPES as [string, ...string[]]),
  subject: z.enum(SUBJECTS as [string, ...string[]]),
  yearGroups: z.array(z.enum(YEAR_GROUPS as [string, ...string[]])).min(1, "Choose at least one year group"),
  level: z.enum(["", "none", ...LEVELS]).optional().transform((v) => (v && v !== "none" ? v : null)),
  durationMins: z.string().optional().transform((v) => (v ? Number(v) : null)).pipe(z.number().int().min(1).max(240).nullable()),
  format: z.string().trim().default("PRINT"),
  publisher: opt(z.string().max(160)),
  isbn: opt(z.string().max(40)),
  edition: opt(z.string().max(40)),
  pageRange: opt(z.string().max(40)),
  licence: z.enum(LICENCES),
  allowedUses: opt(z.string().max(300)),
  licenceExpiry: z.string().optional().transform((v) => (v ? new Date(v) : null)),
  url: opt(z.string().max(500)),
  description: opt(z.string().max(1000)),
  content: opt(z.string().max(20000)),
  answerKey: opt(z.string().max(20000)),
  objectiveCodes: z.string().optional(),
})

function parseForm(fd: FormData) {
  const raw: Record<string, unknown> = Object.fromEntries(fd)
  raw.yearGroups = fd.getAll("yearGroups")
  return resourceSchema.safeParse(raw)
}

export async function saveResourceAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let user
  try {
    user = await assertStaff("OWNER", "INSTRUCTOR")
  } catch (e) {
    return fail(e)
  }
  const parsed = parseForm(fd)
  if (!parsed.success) return fail("Check the highlighted fields", z.flattenError(parsed.error).fieldErrors)
  const { id, objectiveCodes, ...d } = parsed.data
  if (d.url && !/^https?:\/\//.test(d.url)) return fail("Source link must start with http:// or https://", { url: ["Must start with http:// or https://"] })
  const codes = (objectiveCodes ?? "").split(/[\s,]+/).map((c) => c.trim().toUpperCase()).filter(Boolean)
  const objectives = codes.length ? await db.objective.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } }) : []
  const unknown = codes.filter((c) => !objectives.some((o) => o.code === c))
  if (unknown.length) return fail(`Unknown objective code(s): ${unknown.join(", ")}`, { objectiveCodes: [`Unknown: ${unknown.join(", ")}`] })

  const data = { ...d, type: d.type as never, subject: d.subject as never, yearGroups: d.yearGroups as never }
  let resourceId: string
  try {
    if (id) {
      const existing = await db.resource.findUniqueOrThrow({ where: { id } })
      // Editing a published resource creates a new version number; history is kept in the audit log.
      const bump = existing.status === "PUBLISHED"
      await db.resource.update({ where: { id }, data: { ...data, version: bump ? existing.version + 1 : existing.version } })
      if (codes.length || fd.has("objectiveCodes")) {
        await db.resourceObjective.deleteMany({ where: { resourceId: id, objectiveId: { notIn: objectives.map((o) => o.id) } } })
        for (const o of objectives) {
          await db.resourceObjective.upsert({ where: { resourceId_objectiveId: { resourceId: id, objectiveId: o.id } }, create: { resourceId: id, objectiveId: o.id }, update: {} })
        }
      }
      await audit({ actor: user, action: "resource.updated", entityType: "Resource", entityId: id, summary: `Updated "${d.title}"${bump ? ` → version ${existing.version + 1}` : ""}` })
      resourceId = id
    } else {
      const r = await db.resource.create({
        data: { ...data, status: "DRAFT", objectives: { create: objectives.map((o) => ({ objectiveId: o.id })) } },
      })
      await audit({ actor: user, action: "resource.created", entityType: "Resource", entityId: r.id, summary: `Created resource "${r.title}" (draft)` })
      resourceId = r.id
    }
    revalidatePath("/app/resources")
  } catch (e) {
    return fail(e)
  }
  redirect(`/app/resources/${resourceId}`)
}

export async function transitionResourceAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const id = String(fd.get("id"))
    const to = String(fd.get("to")) as ResourceStatus
    const r = await db.resource.findUniqueOrThrow({ where: { id } })
    if (!NEXT_STATUS[r.status].includes(to)) return fail(`Cannot move from ${r.status.toLowerCase()} to ${to.toLowerCase()}`)
    if ((to === "APPROVED" || to === "PUBLISHED") && r.licence === "LICENSED" && r.licenceExpiry && r.licenceExpiry < new Date())
      return fail("The licence for this resource has expired — renew it before approving.")
    if (to === "PUBLISHED" && user.roles.includes("OWNER") === false && user.roles.includes("INSTRUCTOR") === false) return fail("Not authorised")
    await db.resource.update({ where: { id }, data: { status: to } })
    await audit({ actor: user, action: "resource.status", entityType: "Resource", entityId: id, summary: `"${r.title}" ${r.status.toLowerCase()} → ${to.toLowerCase()}` })
    revalidatePath(`/app/resources/${id}`)
    return { ok: true, message: `Moved to ${to.toLowerCase()}` }
  } catch (e) {
    return fail(e)
  }
}

export async function mapObjectiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const resourceId = String(fd.get("resourceId"))
    const code = String(fd.get("code") ?? "").trim().toUpperCase()
    const pages = String(fd.get("pages") ?? "").trim() || null
    const obj = await db.objective.findUnique({ where: { code } })
    if (!obj) return fail(`No objective with code ${code}`)
    await db.resourceObjective.upsert({
      where: { resourceId_objectiveId: { resourceId, objectiveId: obj.id } },
      create: { resourceId, objectiveId: obj.id, pages },
      update: { pages },
    })
    await audit({ actor: user, action: "resource.map_objective", entityType: "Resource", entityId: resourceId, summary: `Mapped ${code}${pages ? ` (pages ${pages})` : ""}` })
    return { ok: true, message: `Mapped to ${code}` }
  } catch (e) {
    return fail(e)
  }
}

export async function unmapObjectiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff("OWNER", "INSTRUCTOR")
    const resourceId = String(fd.get("resourceId"))
    const objectiveId = String(fd.get("objectiveId"))
    await db.resourceObjective.delete({ where: { resourceId_objectiveId: { resourceId, objectiveId } } })
    await audit({ actor: user, action: "resource.unmap_objective", entityType: "Resource", entityId: resourceId, summary: `Removed objective mapping` })
    return { ok: true, message: "Mapping removed" }
  } catch (e) {
    return fail(e)
  }
}
