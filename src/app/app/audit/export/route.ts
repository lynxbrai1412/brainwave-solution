import { NextResponse, type NextRequest } from "next/server"
import { db } from "@/lib/db"
import { getCurrentUser, hasRole } from "@/lib/server/auth"
import { audit } from "@/lib/server/audit"
import { auditWhere, type AuditFilters } from "../_lib/query"

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v)
  // Neutralise spreadsheet formula injection and escape quotes.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return `"${safe.replace(/"/g, '""')}"`
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user || !hasRole(user, "OWNER")) return new NextResponse("Not found", { status: 404 })
  const f = Object.fromEntries(req.nextUrl.searchParams) as AuditFilters
  const events = await db.auditEvent.findMany({
    where: auditWhere(user, f),
    include: { actor: { select: { name: true, email: true } } },
    orderBy: { createdAt: "desc" },
    take: 10_000,
  })
  const header = ["timestamp_utc", "actor", "actor_role", "action", "entity_type", "entity_id", "summary", "source", "restricted", "meta"]
  const rows = events.map((e) => [
    e.createdAt.toISOString(),
    e.actor ? `${e.actor.name} <${e.actor.email}>` : e.source === "automation" ? "SYSTEM" : "",
    e.actorRole ?? "",
    e.action,
    e.entityType,
    e.entityId ?? "",
    e.summary,
    e.source,
    e.restricted ? "yes" : "no",
    e.restricted || e.meta == null ? "" : JSON.stringify(e.meta), // restricted meta never exported
  ])
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")
  await audit({ actor: user, action: "audit.export", entityType: "AuditEvent", summary: `Audit log exported (${events.length} events)` })
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="study-sprouts-audit-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  })
}
