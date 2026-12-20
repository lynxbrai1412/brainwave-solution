import "server-only"
import type { Prisma } from "@/generated/prisma/client"
import { hasRole, type CurrentUser } from "@/lib/server/auth"
import { londonFromISODate } from "@/lib/time"

export type AuditFilters = { action?: string; entity?: string; actor?: string; from?: string; to?: string; restricted?: string; page?: string }

/** Restricted (safeguarding) events are visible only to owners who also hold the safeguarding lead role. */
export function auditWhere(user: CurrentUser, f: AuditFilters): Prisma.AuditEventWhereInput {
  const canRestricted = hasRole(user, "SAFEGUARDING_LEAD")
  const where: Prisma.AuditEventWhereInput = {}
  if (!canRestricted) where.restricted = false
  else if (f.restricted === "only") where.restricted = true
  else if (f.restricted === "exclude") where.restricted = false
  if (f.action) where.action = { startsWith: f.action }
  if (f.entity) where.entityType = f.entity
  if (f.actor === "system") where.actorId = null
  else if (f.actor) where.actorId = f.actor
  const range: Prisma.DateTimeFilter = {}
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) range.gte = londonFromISODate(f.from, "00:00")
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) range.lte = londonFromISODate(f.to, "23:59")
  if (range.gte || range.lte) where.createdAt = range
  return where
}
