import "server-only"
import { db, type Tx } from "@/lib/db"
import type { CurrentUser } from "./auth"

export async function audit(
  args: {
    actor?: CurrentUser | null
    action: string
    entityType: string
    entityId?: string | null
    summary: string
    meta?: Record<string, unknown>
    restricted?: boolean
    source?: string
  },
  tx?: Tx,
) {
  const client = tx ?? db
  await client.auditEvent.create({
    data: {
      actorId: args.actor?.id ?? null,
      actorRole: args.actor?.roles.join(",") ?? (args.source === "automation" ? "SYSTEM" : null),
      action: args.action,
      entityType: args.entityType,
      entityId: args.entityId ?? null,
      summary: args.summary,
      meta: (args.meta ?? undefined) as never,
      restricted: args.restricted ?? false,
      source: args.source ?? "web",
    },
  })
}
