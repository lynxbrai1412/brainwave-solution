"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertGuardian } from "@/lib/server/auth"
import { guardianLearnerLink } from "@/lib/server/access"
import { audit } from "@/lib/server/audit"
import { enqueueMessage } from "@/lib/server/outbox"

const CATEGORIES = ["QUESTION", "CALL_REQUEST", "COMPLAINT", "GOAL_SUGGESTION", "BOOKING_CHANGE", "CONCERN"] as const

const newSchema = z.object({
  category: z.enum(CATEGORIES, { error: "Choose a topic" }),
  learnerId: z.string().optional(),
  subject: z.string().trim().min(3, "Add a short subject").max(120),
  body: z.string().trim().min(2, "Write your message").max(5000),
})

async function notifyStaff(threadId: string, safeguarding: boolean) {
  // Safeguarding concerns go only to the designated lead(s); content is never put in the email.
  const staff = await db.user.findMany({
    where: { active: true, roles: { hasSome: safeguarding ? ["SAFEGUARDING_LEAD"] : ["OWNER"] } },
    select: { email: true },
  })
  for (const s of staff) {
    await enqueueMessage({
      template: safeguarding ? "staff_concern_raised" : "staff_new_message",
      recipient: s.email,
      subject: safeguarding ? "A family has raised a concern — please review in the staff app" : "New message from a family",
      body: "Sign in to the Study Sprouts staff app to read and respond.",
      idempotencyKey: `thread-notify-${threadId}-${Date.now()}-${s.email}`,
    })
  }
}

export async function newThreadAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let threadId: string
  try {
    const user = await assertGuardian()
    const parsed = newSchema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message)
    const d = parsed.data
    const learnerId = d.learnerId && d.learnerId !== "none" ? d.learnerId : null
    if (learnerId && !(await guardianLearnerLink(user.guardianId, learnerId))) return fail("Choose one of your children.")
    const concern = d.category === "CONCERN"
    const t = await db.thread.create({
      data: {
        guardianId: user.guardianId,
        learnerId,
        subject: d.subject,
        category: d.category,
        flaggedSafeguarding: concern,
        messages: { create: { authorId: user.id, body: d.body } },
      },
    })
    await audit({ actor: user, action: "thread.created", entityType: "Thread", entityId: t.id, summary: concern ? "Parent raised a concern (restricted)" : `Parent started a message: ${d.category}`, restricted: concern })
    await notifyStaff(t.id, concern)
    threadId = t.id
  } catch (e) {
    return fail(e)
  }
  revalidatePath("/portal/messages")
  redirect(`/portal/messages/${threadId}`)
}

export async function replyAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertGuardian()
    const threadId = String(fd.get("threadId") ?? "")
    const body = String(fd.get("body") ?? "").trim()
    if (!body) return fail("Write a message first.")
    if (body.length > 5000) return fail("That message is too long.")
    const t = await db.thread.findFirst({ where: { id: threadId, guardianId: user.guardianId } })
    if (!t) return fail("Conversation not found")
    await db.$transaction([
      db.message.create({ data: { threadId: t.id, authorId: user.id, body } }),
      db.thread.update({ where: { id: t.id }, data: { status: "OPEN" } }),
    ])
    await notifyStaff(t.id, t.flaggedSafeguarding)
    revalidatePath(`/portal/messages/${t.id}`)
    return { ok: true, message: "Message sent." }
  } catch (e) {
    return fail(e)
  }
}
