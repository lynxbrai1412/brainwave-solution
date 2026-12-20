"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { addDays } from "date-fns"
import { z } from "zod"
import type { DataRequestType, IncidentStatus } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { londonFromISODate } from "@/lib/time"
import { NEXT_STATUS, INCIDENT_STATUS_LABEL } from "./_lib/transitions"

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim()
const guard = () => assertStaff("OWNER", "SAFEGUARDING_LEAD")

const incidentSchema = z.object({
  category: z.enum(["CONCERN", "COLLECTION", "ACCIDENT", "BEHAVIOUR", "MEDICAL", "OTHER"]),
  occurredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date"),
  occurredTime: z.string().regex(/^\d{2}:\d{2}$/, "Enter the time"),
  description: z.string().trim().min(10, "Describe what was seen or heard (at least 10 characters)"),
  witnesses: z.string().trim().optional(),
  actionsTaken: z.string().trim().optional(),
  escalation: z.string().trim().optional(),
  referralRef: z.string().trim().optional(),
  learnerId: z.string().optional(),
  occurrenceId: z.string().optional(),
})

export async function createIncidentAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let id: string
  try {
    const user = await guard()
    const parsed = incidentSchema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message, z.flattenError(parsed.error).fieldErrors)
    const d = parsed.data
    const occurredAt = londonFromISODate(d.occurredDate, d.occurredTime)
    if (occurredAt.getTime() > Date.now() + 5 * 60_000) return fail("The incident time cannot be in the future")
    const inc = await db.incident.create({
      data: {
        category: d.category,
        occurredAt,
        description: d.description,
        witnesses: d.witnesses || null,
        actionsTaken: d.actionsTaken || null,
        escalation: d.escalation || null,
        referralRef: d.referralRef || null,
        learnerId: d.learnerId && d.learnerId !== "none" ? d.learnerId : null,
        occurrenceId: d.occurrenceId && d.occurrenceId !== "none" ? d.occurrenceId : null,
        status: d.referralRef ? "REFERRED" : "OPEN",
        reportedById: user.id,
      },
    })
    await audit({ actor: user, action: "incident.created", entityType: "Incident", entityId: inc.id, summary: `Incident recorded (${d.category.toLowerCase()})`, restricted: true })
    id = inc.id
  } catch (e) {
    return fail(e)
  }
  redirect(`/app/safeguarding/incidents/${id}`)
}

export async function updateIncidentStatusAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await guard()
    const inc = await db.incident.findUniqueOrThrow({ where: { id: str(fd, "incidentId") } })
    const next = str(fd, "status") as IncidentStatus
    if (!NEXT_STATUS[inc.status].includes(next)) return fail(`Cannot move from ${INCIDENT_STATUS_LABEL[inc.status]} to ${INCIDENT_STATUS_LABEL[next] ?? next}`)
    const note = str(fd, "note")
    const referralRef = str(fd, "referralRef")
    if (next === "REFERRED" && !referralRef && !inc.referralRef) return fail("Add the referral reference (e.g. Medway Front Door case number)")
    if ((next === "RESOLVED" || next === "REVIEWED") && note.length < 5) return fail("Add a short note explaining the outcome")
    const stamp = `[${new Date().toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "short", timeStyle: "short" })} · ${user.name} · ${INCIDENT_STATUS_LABEL[next]}] ${note}`.trim()
    await db.incident.update({
      where: { id: inc.id },
      data: {
        status: next,
        referralRef: referralRef || inc.referralRef,
        followUp: inc.followUp ? `${inc.followUp}\n${stamp}` : stamp,
      },
    })
    await audit({ actor: user, action: "incident.status", entityType: "Incident", entityId: inc.id, summary: `Incident moved ${inc.status} → ${next}`, restricted: true })
    revalidatePath(`/app/safeguarding/incidents/${inc.id}`)
    return { ok: true, message: `Marked ${INCIDENT_STATUS_LABEL[next].toLowerCase()}` }
  } catch (e) {
    return fail(e)
  }
}

export async function addIncidentNoteAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await guard()
    const note = str(fd, "note")
    if (note.length < 3) return fail("Write a note first")
    const inc = await db.incident.findUniqueOrThrow({ where: { id: str(fd, "incidentId") } })
    const stamp = `[${new Date().toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "short", timeStyle: "short" })} · ${user.name}] ${note}`
    await db.incident.update({ where: { id: inc.id }, data: { followUp: inc.followUp ? `${inc.followUp}\n${stamp}` : stamp } })
    await audit({ actor: user, action: "incident.note", entityType: "Incident", entityId: inc.id, summary: "Follow-up note added", restricted: true })
    return { ok: true, message: "Note added" }
  } catch (e) {
    return fail(e)
  }
}

export async function saveStaffCheckAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await guard()
    const userId = str(fd, "userId")
    const type = str(fd, "type")
    const verified = str(fd, "verifiedAt")
    const expires = str(fd, "expiresAt")
    if (!userId || !type) return fail("Choose a staff member and check type")
    if (!/^\d{4}-\d{2}-\d{2}$/.test(verified)) return fail("Enter the date the check was verified")
    const verifiedAt = londonFromISODate(verified, "12:00")
    const expiresAt = expires ? londonFromISODate(expires, "12:00") : null
    if (expiresAt && expiresAt <= verifiedAt) return fail("Expiry must be after the verification date")
    const c = await db.staffCheck.create({
      data: { userId, type, reference: str(fd, "reference") || null, verifiedAt, expiresAt, notes: str(fd, "notes") || null },
    })
    await audit({ actor: user, action: "staff_check.recorded", entityType: "StaffCheck", entityId: c.id, summary: `${type} recorded for staff member`, restricted: true })
    revalidatePath("/app/safeguarding/staff")
    return { ok: true, message: "Check recorded" }
  } catch (e) {
    return fail(e)
  }
}

export async function logDataRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await guard()
    const guardianId = str(fd, "guardianId")
    const type = str(fd, "type") as DataRequestType
    if (!guardianId) return fail("Choose the requesting guardian")
    if (!["ACCESS", "RECTIFICATION", "RESTRICTION", "ERASURE", "PORTABILITY"].includes(type)) return fail("Choose a request type")
    const r = await db.dataRequest.create({
      data: { guardianId, type, details: str(fd, "details") || null, dueAt: addDays(new Date(), 30) },
    })
    await audit({ actor: user, action: "data_request.logged", entityType: "DataRequest", entityId: r.id, summary: `${type} request logged (due in one month)`, restricted: true })
    revalidatePath("/app/safeguarding/data-requests")
    return { ok: true, message: "Request logged — due in one month" }
  } catch (e) {
    return fail(e)
  }
}

export async function updateDataRequestAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await guard()
    const id = str(fd, "requestId")
    const status = str(fd, "status")
    const resolution = str(fd, "resolution")
    if (!["RECEIVED", "IN_PROGRESS", "COMPLETED", "REFUSED"].includes(status)) return fail("Choose a status")
    if ((status === "COMPLETED" || status === "REFUSED") && resolution.length < 5) return fail("Record the resolution and rationale")
    await db.dataRequest.update({
      where: { id },
      data: { status, resolution: resolution || null, resolvedAt: status === "COMPLETED" || status === "REFUSED" ? new Date() : null },
    })
    await audit({ actor: user, action: "data_request.updated", entityType: "DataRequest", entityId: id, summary: `Data request marked ${status.toLowerCase()}`, restricted: true })
    revalidatePath("/app/safeguarding/data-requests")
    return { ok: true, message: "Request updated" }
  } catch (e) {
    return fail(e)
  }
}
