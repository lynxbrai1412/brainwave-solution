import "server-only"
import { cache } from "react"
import { redirect, forbidden } from "next/navigation"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import type { Role } from "@/generated/prisma/enums"
import { STAFF_ROLES } from "@/lib/constants"
import { readSession } from "./session"

export type CurrentUser = {
  id: string
  email: string
  name: string
  roles: Role[]
  mfaEnabled: boolean
  guardianId: string | null
  isStaff: boolean
}

export const MAX_FAILED_LOGINS = 5
export const LOCKOUT_MINUTES = 15

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12)
}

export async function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash)
}

/**
 * Resolve the signed-in user. Re-checks the database on every request so a
 * deactivated user or bumped sessionVersion loses access on the next
 * authorisation check (IAM-03).
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const s = await readSession()
  if (!s) return null
  const u = await db.user.findUnique({
    where: { id: s.uid },
    include: { guardian: { select: { id: true } } },
  })
  if (!u || !u.active || u.sessionVersion !== s.sv) return null
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    roles: u.roles,
    mfaEnabled: u.mfaEnabled,
    guardianId: u.guardian?.id ?? null,
    isStaff: u.roles.some((r) => STAFF_ROLES.includes(r)),
  }
})

export function hasRole(user: CurrentUser | null, ...roles: Role[]) {
  return !!user && user.roles.some((r) => roles.includes(r))
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser()
  if (!u) redirect("/login")
  return u
}

/** Staff area guard. Pass roles to restrict further (e.g. finance pages). */
export async function requireStaff(...roles: Role[]): Promise<CurrentUser> {
  const u = await requireUser()
  if (!u.isStaff) redirect("/portal")
  if (roles.length && !hasRole(u, ...roles)) forbidden()
  return u
}

/** Parent portal guard: returns user with a guaranteed guardianId. */
export async function requireGuardian(): Promise<CurrentUser & { guardianId: string }> {
  const u = await requireUser()
  if (!u.guardianId) redirect(u.isStaff ? "/app" : "/login")
  return u as CurrentUser & { guardianId: string }
}

/** For server actions: throw instead of redirect. */
export async function assertStaff(...roles: Role[]): Promise<CurrentUser> {
  const u = await getCurrentUser()
  if (!u || !u.isStaff) throw new Error("Not authorised")
  if (roles.length && !hasRole(u, ...roles)) throw new Error("Not authorised for this action")
  return u
}

export async function assertGuardian(): Promise<CurrentUser & { guardianId: string }> {
  const u = await getCurrentUser()
  if (!u || !u.guardianId) throw new Error("Not authorised")
  return u as CurrentUser & { guardianId: string }
}

/** Roles allowed to see restricted learner fields (medical, support needs, collection passwords). */
export function canSeeRestricted(user: CurrentUser) {
  return hasRole(user, "OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD")
}

export function canSeeFinance(user: CurrentUser) {
  return hasRole(user, "OWNER", "FINANCE")
}

export function canSeeSafeguarding(user: CurrentUser) {
  return hasRole(user, "OWNER", "SAFEGUARDING_LEAD")
}
