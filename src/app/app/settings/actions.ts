"use server"

import { randomBytes } from "node:crypto"
import { revalidatePath } from "next/cache"
import type { ConsentType, Role } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { fail, type ActionResult } from "@/lib/action"
import { DEFAULT_SETTINGS, MAX_SEATS, ROLE_LABEL, STAFF_ROLES, type OperatingSettings } from "@/lib/constants"
import { formatGBP } from "@/lib/format"
import { londonFromISODate } from "@/lib/time"
import { assertStaff, hashPassword } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { setSetting } from "@/lib/server/settings"
import { cancelOccurrence } from "@/lib/server/operations"
import { runScheduledJobs } from "@/lib/server/jobs"
import { processOutbox, replayOutbox } from "@/lib/server/outbox"
import { parsePounds } from "../billing/_lib/money"

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim()
const owner = () => assertStaff("OWNER")
const PRICE_CODES = { TRIAL: "Trial session", LOWER_HOURLY: "Reception–Year 2 (per child per hour)", UPPER_HOURLY: "Year 3–Year 6 (per child per hour)" } as const

// ───────────── Prices ─────────────

export async function addPriceRuleAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const code = str(fd, "code") as keyof typeof PRICE_CODES
    if (!(code in PRICE_CODES)) return fail("Choose a price")
    const amount = parsePounds(fd.get("amount"))
    if (!amount || amount > 20000) return fail("Enter a price between £0.01 and £200")
    const from = str(fd, "effectiveFrom")
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return fail("Choose the effective date")
    const effectiveFrom = londonFromISODate(from, "00:00")
    await db.$transaction(async (tx) => {
      const later = await tx.priceRule.findFirst({ where: { code, effectiveFrom: { gte: effectiveFrom } } })
      if (later) throw new Error("A price for this product already starts on or after that date. Choose a later date.")
      // Close the rule that is open at the new start date.
      await tx.priceRule.updateMany({
        where: { code, effectiveFrom: { lt: effectiveFrom }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: effectiveFrom } }] },
        data: { effectiveTo: effectiveFrom },
      })
      const r = await tx.priceRule.create({ data: { code, label: PRICE_CODES[code], amountPence: amount, effectiveFrom, createdById: actor.id } })
      await audit({ actor, action: "settings.price", entityType: "PriceRule", entityId: r.id, summary: `${PRICE_CODES[code]} set to ${formatGBP(amount)} from ${from}` }, tx)
    })
    revalidatePath("/app/settings/prices")
    return { ok: true, message: "New price scheduled. Existing bookings keep their price." }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Operating policies ─────────────

const NUMBER_LIMITS: Partial<Record<keyof OperatingSettings, [number, number]>> = {
  trialHoldMinutes: [5, 120],
  trialDurationMins: [15, 120],
  cancellationWindowHours: [0, 168],
  makeUpExpiryDays: [1, 365],
  reportCutoffDay: [0, 6],
  reminderHoursBefore: [1, 168],
  invoiceDueDays: [0, 60],
  waitlistOfferHours: [1, 168],
}

export async function saveSettingsAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const changed: string[] = []
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof OperatingSettings)[]) {
      if (!fd.has(key)) continue
      const raw = str(fd, key)
      const def = DEFAULT_SETTINGS[key]
      if (typeof def === "number") {
        const n = Number(raw)
        const [min, max] = NUMBER_LIMITS[key] ?? [0, 10000]
        if (!Number.isInteger(n) || n < min || n > max) return fail(`${key}: enter a whole number between ${min} and ${max}`)
        await setSetting(key, n, actor.id)
      } else {
        if (key === "reportCutoffTime" && !/^\d{2}:\d{2}$/.test(raw)) return fail("Report cut-off time must be HH:MM")
        if (key === "bankSortCode" && !/^\d{2}-\d{2}-\d{2}$/.test(raw)) return fail("Sort code must look like 00-00-00")
        if (key === "bankAccount" && !/^\d{8}$/.test(raw)) return fail("Account number must be 8 digits")
        await setSetting(key, raw, actor.id)
      }
      changed.push(key)
    }
    await audit({ actor, action: "settings.policies", entityType: "Setting", summary: `Operating policies updated (${changed.join(", ")})` })
    revalidatePath("/app/settings")
    return { ok: true, message: "Policies saved" }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Closures ─────────────

export async function addClosureAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const start = str(fd, "startDate")
    const end = str(fd, "endDate") || start
    const reason = str(fd, "reason")
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return fail("Enter valid dates")
    if (reason.length < 3) return fail("Give a reason (e.g. half term)")
    const startDate = londonFromISODate(start, "00:00")
    const endDate = londonFromISODate(end, "23:59")
    if (endDate < startDate) return fail("End date must be on or after the start date")
    const c = await db.closure.create({ data: { startDate, endDate, reason } })
    await audit({ actor, action: "settings.closure", entityType: "Closure", entityId: c.id, summary: `Closure added ${start}–${end}: ${reason}` })
    revalidatePath("/app/settings/closures")
    return { ok: true, message: "Closure added. New sessions will skip these dates." }
  } catch (e) {
    return fail(e)
  }
}

export async function deleteClosureAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const c = await db.closure.delete({ where: { id: str(fd, "closureId") } })
    await audit({ actor, action: "settings.closure_removed", entityType: "Closure", entityId: c.id, summary: `Closure removed: ${c.reason}` })
    revalidatePath("/app/settings/closures")
    return { ok: true, message: "Closure removed" }
  } catch (e) {
    return fail(e)
  }
}

export async function cancelClosureSessionsAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const c = await db.closure.findUniqueOrThrow({ where: { id: str(fd, "closureId") } })
    const occs = await db.occurrence.findMany({ where: { status: "SCHEDULED", startsAt: { gte: c.startDate, lte: c.endDate } } })
    let families = 0
    for (const o of occs) {
      const r = await cancelOccurrence(o.id, c.reason, actor)
      families += r.affected
    }
    revalidatePath("/app/settings/closures")
    return { ok: true, message: `${occs.length} session(s) cancelled; ${families} booking(s) credited and notified individually` }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Policies ─────────────

export async function publishPolicyAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const type = str(fd, "type") as ConsentType
    const version = str(fd, "version")
    const title = str(fd, "title")
    const body = str(fd, "body")
    if (!["TERMS", "PRIVACY", "MARKETING", "IMAGE_USE", "DIGITAL_ACCESS", "DATA_SHARING"].includes(type)) return fail("Choose a policy type")
    if (!/^[\w.-]{1,12}$/.test(version)) return fail("Version should look like 1.1")
    if (title.length < 3 || body.length < 20) return fail("Add a title and the full policy text")
    const exists = await db.policyVersion.findUnique({ where: { type_version: { type, version } } })
    if (exists) return fail(`Version ${version} already exists for this policy`)
    await db.$transaction(async (tx) => {
      await tx.policyVersion.updateMany({ where: { type, isCurrent: true }, data: { isCurrent: false } })
      const p = await tx.policyVersion.create({ data: { type, version, title, body, isCurrent: true } })
      await audit({ actor, action: "settings.policy_published", entityType: "PolicyVersion", entityId: p.id, summary: `${type} v${version} published` }, tx)
    })
    revalidatePath("/app/settings/policies")
    return { ok: true, message: `Version ${version} published. Families accept it at their next booking.` }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Users & roles ─────────────

function parseRoles(fd: FormData): Role[] {
  return fd.getAll("roles").map(String).filter((r): r is Role => (STAFF_ROLES as string[]).includes(r))
}

export async function createStaffAction(_: ActionResult, fd: FormData): Promise<ActionResult<{ tempPassword: string }>> {
  try {
    const actor = await owner()
    const name = str(fd, "name")
    const email = str(fd, "email").toLowerCase()
    const roles = parseRoles(fd)
    if (name.length < 2) return fail("Enter the staff member's name")
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Enter a valid email")
    if (!roles.length) return fail("Choose at least one role")
    if (await db.user.findUnique({ where: { email } })) return fail("A user with this email already exists")
    const tempPassword = `${randomBytes(6).toString("base64url")}7a`
    const u = await db.user.create({ data: { name, email, roles, passwordHash: await hashPassword(tempPassword) } })
    await audit({ actor, action: "user.created", entityType: "User", entityId: u.id, summary: `Staff account created for ${email} (${roles.map((r) => ROLE_LABEL[r]).join(", ")})` })
    revalidatePath("/app/settings/users")
    return { ok: true, message: "Staff account created", data: { tempPassword } }
  } catch (e) {
    return fail(e)
  }
}

export async function updateRolesAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const userId = str(fd, "userId")
    const roles = parseRoles(fd)
    if (!roles.length) return fail("A staff member needs at least one role. Deactivate the account instead.")
    if (userId === actor.id && !roles.includes("OWNER")) return fail("You cannot remove your own owner role")
    const u = await db.user.findUniqueOrThrow({ where: { id: userId } })
    const keepParent = u.roles.includes("PARENT") ? (["PARENT"] as Role[]) : []
    await db.user.update({ where: { id: userId }, data: { roles: [...roles, ...keepParent], sessionVersion: { increment: 1 } } })
    await audit({ actor, action: "user.roles", entityType: "User", entityId: userId, summary: `Roles for ${u.email} changed to ${roles.map((r) => ROLE_LABEL[r]).join(", ")}; sessions revoked` })
    revalidatePath("/app/settings/users")
    return { ok: true, message: "Roles updated. Their existing sessions have been signed out." }
  } catch (e) {
    return fail(e)
  }
}

export async function setUserActiveAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const userId = str(fd, "userId")
    const activate = str(fd, "active") === "true"
    if (userId === actor.id) return fail("You cannot deactivate your own account")
    const u = await db.user.update({ where: { id: userId }, data: { active: activate, sessionVersion: { increment: 1 }, lockedUntil: null, failedLogins: 0 } })
    await audit({ actor, action: activate ? "user.reactivated" : "user.deactivated", entityType: "User", entityId: userId, summary: `${u.email} ${activate ? "reactivated" : "deactivated — access revoked at next authorisation check"}` })
    revalidatePath("/app/settings/users")
    return { ok: true, message: activate ? "Account reactivated" : "Account deactivated and signed out everywhere" }
  } catch (e) {
    return fail(e)
  }
}

export async function resetUserMfaAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const userId = str(fd, "userId")
    const u = await db.user.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecret: null, sessionVersion: { increment: 1 } } })
    await audit({ actor, action: "user.mfa_reset", entityType: "User", entityId: userId, summary: `MFA reset for ${u.email}` })
    revalidatePath("/app/settings/users")
    return { ok: true, message: "MFA reset — they must enrol again" }
  } catch (e) {
    return fail(e)
  }
}

export async function resetUserPasswordAction(_: ActionResult, fd: FormData): Promise<ActionResult<{ tempPassword: string }>> {
  try {
    const actor = await owner()
    const userId = str(fd, "userId")
    const tempPassword = `${randomBytes(6).toString("base64url")}7a`
    const u = await db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(tempPassword), sessionVersion: { increment: 1 }, lockedUntil: null, failedLogins: 0 } })
    await audit({ actor, action: "user.password_reset_admin", entityType: "User", entityId: userId, summary: `Temporary password issued for ${u.email}` })
    return { ok: true, message: "Temporary password issued", data: { tempPassword } }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Locations & rooms ─────────────

export async function saveLocationAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const id = str(fd, "locationId")
    const name = str(fd, "name")
    const address = str(fd, "address") || null
    if (name.length < 2) return fail("Enter a location name")
    const loc = id
      ? await db.location.update({ where: { id }, data: { name, address } })
      : await db.location.create({ data: { name, address } })
    await audit({ actor, action: "settings.location", entityType: "Location", entityId: loc.id, summary: `Location ${id ? "updated" : "added"}: ${name}` })
    revalidatePath("/app/settings/locations")
    return { ok: true, message: "Location saved" }
  } catch (e) {
    return fail(e)
  }
}

export async function saveRoomAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const id = str(fd, "roomId")
    const name = str(fd, "name")
    const capacity = Number(str(fd, "capacity") || MAX_SEATS)
    if (name.length < 1) return fail("Enter a room name")
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_SEATS) return fail(`Room capacity must be 1–${MAX_SEATS} children (service cap)`)
    const room = id
      ? await db.room.update({ where: { id }, data: { name, capacity } })
      : await db.room.create({ data: { name, capacity, locationId: str(fd, "locationId") } })
    await audit({ actor, action: "settings.room", entityType: "Room", entityId: room.id, summary: `Room ${id ? "updated" : "added"}: ${name}` })
    revalidatePath("/app/settings/locations")
    return { ok: true, message: "Room saved" }
  } catch (e) {
    return fail(e)
  }
}

// ───────────── Automations & outbox ─────────────

export async function runAutomationsAction(): Promise<ActionResult<Record<string, number>>> {
  try {
    const actor = await owner()
    const result = await runScheduledJobs()
    await audit({ actor, action: "automation.manual_run", entityType: "System", summary: "Automations run manually from Settings" })
    revalidatePath("/app/settings/automations")
    return { ok: true, message: "Automations complete", data: result }
  } catch (e) {
    return fail(e)
  }
}

export async function processOutboxAction(): Promise<ActionResult> {
  try {
    await owner()
    const r = await processOutbox()
    revalidatePath("/app/settings/automations")
    return { ok: true, message: `Outbox processed: ${r.sent} sent, ${r.failed} failed` }
  } catch (e) {
    return fail(e)
  }
}

export async function replayOutboxAction(_: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    const actor = await owner()
    const id = str(fd, "eventId")
    const ev = await db.outboxEvent.findUniqueOrThrow({ where: { id } })
    if (!["FAILED", "DEAD"].includes(ev.status)) return fail("Only failed messages can be replayed")
    await replayOutbox(id)
    await audit({ actor, action: "outbox.replay", entityType: "OutboxEvent", entityId: id, summary: `Message replay queued (${ev.template})` })
    revalidatePath("/app/settings/automations")
    return { ok: true, message: "Queued for redelivery (idempotent)" }
  } catch (e) {
    return fail(e)
  }
}
