"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertGuardian } from "@/lib/server/auth"
import { guardianLearnerLink } from "@/lib/server/access"
import { audit } from "@/lib/server/audit"
import { enqueueMessage } from "@/lib/server/outbox"
import { CHANGE_FIELDS } from "../../_lib/change-fields"


const schema = z.object({
  learnerId: z.string().min(1),
  field: z.enum(Object.keys(CHANGE_FIELDS) as [keyof typeof CHANGE_FIELDS, ...(keyof typeof CHANGE_FIELDS)[]], { error: "Choose what you'd like to change" }),
  newValue: z.string().trim().min(2, "Tell us the new details").max(1000),
})

/**
 * Material changes are routed to staff for verification (REG-09) — never applied directly.
 * Restricted to guardians with authority for this child.
 */
export async function requestChangeAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const parsed = schema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const d = parsed.data
    const link = await guardianLearnerLink(user.guardianId, d.learnerId)
    if (!link) return fail("Not found")
    if (!link.hasAuthority) return fail("Only a guardian with authority for this child can request changes. Please message us.")
    const learner = await db.learner.findUniqueOrThrow({ where: { id: d.learnerId } })
    const old =
      d.field === "emergencyContact"
        ? [learner.emergencyName, learner.emergencyRelation, learner.emergencyPhone].filter(Boolean).join(", ")
        : d.field === "allergies" ? learner.allergies
        : d.field === "medicalNotes" ? learner.medicalNotes
        : d.field === "supportNeeds" ? learner.supportNeeds
        : d.field === "yearGroup" ? learner.yearGroup
        : d.field === "school" ? learner.school
        : null
    const cr = await db.changeRequest.create({
      data: { guardianId: user.guardianId, learnerId: learner.id, field: d.field, oldValue: old ?? null, newValue: d.newValue },
    })
    await audit({ actor: user, action: "change_request.created", entityType: "Learner", entityId: learner.id, summary: `Change requested for ${learner.firstName}: ${CHANGE_FIELDS[d.field]}`, meta: { changeRequestId: cr.id } })
    const owners = await db.user.findMany({ where: { active: true, roles: { has: "OWNER" } }, select: { email: true } })
    for (const o of owners) {
      await enqueueMessage({
        template: "staff_change_request",
        recipient: o.email,
        subject: "A family has requested a record change",
        body: `A guardian has requested a change (${CHANGE_FIELDS[d.field]}). Please review and verify it in the staff app.`,
        idempotencyKey: `cr-${cr.id}-${o.email}`,
      })
    }
    revalidatePath(`/portal/children/${learner.id}`)
    return { ok: true, message: "Thanks — we'll verify this change and update the record. You'll see it as pending until then." }
  } catch (e) {
    return fail(e)
  }
}
