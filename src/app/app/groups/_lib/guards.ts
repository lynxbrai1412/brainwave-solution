import "server-only"
import { db } from "@/lib/db"
import { hasRole, type CurrentUser } from "@/lib/server/auth"

/** Owners manage every group; instructors only their own (no cross-group data by default). */
export function canManageGroup(user: CurrentUser, group: { tutorId: string }) {
  return hasRole(user, "OWNER") || group.tutorId === user.id
}

export async function assertGroupAccess(user: CurrentUser, groupId: string) {
  const g = await db.group.findUnique({ where: { id: groupId } })
  if (!g || !canManageGroup(user, g)) throw new Error("You can only manage your own groups.")
  return g
}

export async function assertOccurrenceAccess(user: CurrentUser, occurrenceId: string) {
  const o = await db.occurrence.findUnique({ where: { id: occurrenceId }, include: { group: true } })
  if (!o || !canManageGroup(user, o.group)) throw new Error("You can only manage sessions for your own groups.")
  return o
}
