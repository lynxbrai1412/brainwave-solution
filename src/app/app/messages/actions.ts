"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { assertStaff, hasRole, type CurrentUser } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { enqueueMessage } from "@/lib/server/outbox"
import { THREAD_CATEGORIES, THREAD_STATUSES, canSeeFlagged, threadScope } from "./_lib"

const STAFF = ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] as const

async function loadThread(user: CurrentUser, id: string) {
  const scope = await threadScope(user)
  return db.thread.findFirst({ where: { AND: [{ id }, scope] }, include: { guardian: true } })
}

/** Non-sensitive notification: never includes the message content. */
async function notifyGuardian(threadId: string, messageId: string, guardian: { email: string; firstName: string }) {
  await enqueueMessage({
    template: "parent_new_message",
    recipient: guardian.email,
    subject: "You have a new message from Study Sprouts",
    body: `Hello ${guardian.firstName}, there is a new message for you in your Study Sprouts parent portal. Please sign in to read it.`,
    idempotencyKey: `thread-${threadId}-msg-${messageId}-${guardian.email}`,
    payload: { threadId },
  })
}

export async function staffReplyAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...STAFF)
    const id = String(fd.get("threadId") ?? "")
    const body = String(fd.get("body") ?? "").trim()
    const next = z.enum(THREAD_STATUSES).catch("AWAITING_PARENT").parse(fd.get("nextStatus"))
    if (!body) return fail("Write a reply first.", { body: ["Write a reply first."] })
    if (body.length > 5000) return fail("That reply is too long.")
    const t = await loadThread(user, id)
    if (!t) return fail("Conversation not found")
    const m = await db.$transaction(async (tx) => {
      const m = await tx.message.create({ data: { threadId: t.id, authorId: user.id, body } })
      await tx.thread.update({
        where: { id: t.id },
        data: { status: next, ownerId: t.ownerId ?? user.id },
      })
      return m
    })
    await notifyGuardian(t.id, m.id, t.guardian)
    await audit({ actor: user, action: "thread.replied", entityType: "Thread", entityId: t.id, summary: "Staff replied to family", restricted: t.flaggedSafeguarding })
    revalidatePath(`/app/messages/${t.id}`)
    revalidatePath("/app/messages")
    return { ok: true, message: "Reply sent — the family has been notified." }
  } catch (e) {
    return fail(e)
  }
}

export async function setThreadStatusAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...STAFF)
    const status = z.enum(THREAD_STATUSES).parse(fd.get("status"))
    const t = await loadThread(user, String(fd.get("threadId") ?? ""))
    if (!t) return fail("Conversation not found")
    await db.thread.update({ where: { id: t.id }, data: { status } })
    await audit({ actor: user, action: "thread.status", entityType: "Thread", entityId: t.id, summary: `Status ${t.status} → ${status}`, restricted: t.flaggedSafeguarding })
    revalidatePath(`/app/messages/${t.id}`)
    return { ok: true, message: "Status updated" }
  } catch (e) {
    return fail(e)
  }
}

export async function assignThreadAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...STAFF)
    const t = await loadThread(user, String(fd.get("threadId") ?? ""))
    if (!t) return fail("Conversation not found")
    const raw = String(fd.get("ownerId") ?? "")
    const ownerId = raw && raw !== "none" ? raw : null
    if (ownerId) {
      const staff = await db.user.findFirst({ where: { id: ownerId, active: true, roles: { hasSome: ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"] } } })
      if (!staff) return fail("Choose an active staff member")
      if (t.flaggedSafeguarding && !staff.roles.some((r) => r === "OWNER" || r === "SAFEGUARDING_LEAD")) {
        return fail("Safeguarding conversations can only be assigned to the owner or a safeguarding lead.")
      }
    }
    await db.thread.update({ where: { id: t.id }, data: { ownerId } })
    await audit({ actor: user, action: "thread.assigned", entityType: "Thread", entityId: t.id, summary: ownerId ? "Conversation assigned" : "Conversation unassigned", restricted: t.flaggedSafeguarding })
    revalidatePath(`/app/messages/${t.id}`)
    return { ok: true, message: "Owner updated" }
  } catch (e) {
    return fail(e)
  }
}

export async function flagSafeguardingAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const user = await assertStaff(...STAFF)
    const flag = fd.get("flag") === "true"
    const t = await loadThread(user, String(fd.get("threadId") ?? ""))
    if (!t) return fail("Conversation not found")
    if (!flag && !canSeeFlagged(user)) return fail("Only the owner or a safeguarding lead can remove a safeguarding flag.")
    const reason = String(fd.get("reason") ?? "").trim()
    if (!reason) return fail("Give a short reason — it is kept in the restricted audit log.")
    // Instructors can raise a flag; once flagged they lose access, so unassign them.
    const ownerId = flag && t.ownerId && !hasRole(user, "OWNER", "SAFEGUARDING_LEAD") ? null : t.ownerId
    await db.thread.update({ where: { id: t.id }, data: { flaggedSafeguarding: flag, ownerId } })
    await audit({
      actor: user,
      action: flag ? "thread.safeguarding_flagged" : "thread.safeguarding_unflagged",
      entityType: "Thread",
      entityId: t.id,
      summary: `${flag ? "Flagged" : "Unflagged"} for safeguarding: ${reason}`,
      restricted: true,
    })
    if (flag) {
      const leads = await db.user.findMany({ where: { active: true, roles: { has: "SAFEGUARDING_LEAD" } }, select: { email: true } })
      for (const l of leads) {
        await enqueueMessage({
          template: "staff_concern_raised",
          recipient: l.email,
          subject: "A conversation has been flagged for safeguarding review",
          body: "Sign in to the Study Sprouts staff app to review it.",
          idempotencyKey: `thread-flag-${t.id}-${Date.now()}-${l.email}`,
        })
      }
    }
    revalidatePath("/app/messages")
    revalidatePath(`/app/messages/${t.id}`)
    return { ok: true, message: flag ? "Flagged — the safeguarding lead has been notified." : "Safeguarding flag removed" }
  } catch (e) {
    return fail(e)
  }
}

const newSchema = z.object({
  guardianId: z.string().min(1, "Choose a family"),
  learnerId: z.string().optional(),
  category: z.enum(THREAD_CATEGORIES),
  subject: z.string().trim().min(3, "Add a short subject").max(120),
  body: z.string().trim().min(2, "Write your message").max(5000),
})

export async function newThreadAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  let id: string
  try {
    const user = await assertStaff(...STAFF)
    const parsed = newSchema.safeParse(Object.fromEntries(fd))
    if (!parsed.success) return fail(parsed.error.issues[0]!.message, z.flattenError(parsed.error).fieldErrors)
    const d = parsed.data
    const g = await db.guardian.findUnique({ where: { id: d.guardianId }, include: { links: true } })
    if (!g) return fail("Family not found")
    const learnerId = d.learnerId && d.learnerId !== "none" ? d.learnerId : null
    if (learnerId && !g.links.some((l) => l.learnerId === learnerId)) return fail("That child is not linked to this guardian.")
    const flagged = d.category === "CONCERN"
    if (flagged && !canSeeFlagged(user)) return fail("Concerns must be raised with the safeguarding lead, not via a family message.")
    const t = await db.thread.create({
      data: {
        guardianId: g.id,
        learnerId,
        subject: d.subject,
        category: d.category,
        status: "AWAITING_PARENT",
        ownerId: user.id,
        flaggedSafeguarding: flagged,
        messages: { create: { authorId: user.id, body: d.body } },
      },
      include: { messages: true },
    })
    await notifyGuardian(t.id, t.messages[0]!.id, g)
    await audit({ actor: user, action: "thread.created", entityType: "Thread", entityId: t.id, summary: `Staff started a conversation (${d.category})`, restricted: flagged })
    id = t.id
  } catch (e) {
    return fail(e)
  }
  revalidatePath("/app/messages")
  redirect(`/app/messages/${id}`)
}
