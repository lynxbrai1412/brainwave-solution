import Link from "next/link"
import { DownloadIcon, LockIcon } from "lucide-react"
import { db } from "@/lib/db"
import { hasRole, requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Field, FieldLabel } from "@/components/ui/field"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { PageHeader } from "@/components/app/page-header"
import { auditWhere, type AuditFilters } from "./_lib/query"

export const metadata = { title: "Audit log" }
const PAGE_SIZE = 50

function NativeSelect(props: React.ComponentProps<"select">) {
  return <select {...props} className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30" />
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<AuditFilters> }) {
  const user = await requireStaff("OWNER")
  const f = await searchParams
  const page = Math.max(1, Number(f.page) || 1)
  const where = auditWhere(user, f)
  const canRestricted = hasRole(user, "SAFEGUARDING_LEAD")
  const [events, total, entities, actors] = await Promise.all([
    db.auditEvent.findMany({ where, include: { actor: { select: { name: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.auditEvent.count({ where }),
    db.auditEvent.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } }),
    db.user.findMany({ where: { auditEvents: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && k !== "page") as [string, string][])
    u.set("page", String(p))
    return `?${u.toString()}`
  }
  const exportQs = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && k !== "page") as [string, string][]).toString()
  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit log"
        description="Immutable record of sign-ins, sensitive reads, changes, exports, permission grants and automations. Entries cannot be edited or deleted."
        actions={<Button asChild variant="outline"><a href={`/app/audit/export${exportQs ? `?${exportQs}` : ""}`}><DownloadIcon /> Export CSV</a></Button>}
      />
      <Card>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
            <Field><FieldLabel htmlFor="a-action">Action starts with</FieldLabel><Input id="a-action" name="action" defaultValue={f.action ?? ""} placeholder="e.g. finance." /></Field>
            <Field>
              <FieldLabel htmlFor="a-entity">Record type</FieldLabel>
              <NativeSelect id="a-entity" name="entity" defaultValue={f.entity ?? ""}>
                <option value="">Any</option>
                {entities.map((e) => <option key={e.entityType} value={e.entityType}>{e.entityType}</option>)}
              </NativeSelect>
            </Field>
            <Field>
              <FieldLabel htmlFor="a-actor">Actor</FieldLabel>
              <NativeSelect id="a-actor" name="actor" defaultValue={f.actor ?? ""}>
                <option value="">Anyone</option>
                <option value="system">System / automation</option>
                {actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </NativeSelect>
            </Field>
            <Field><FieldLabel htmlFor="a-from">From</FieldLabel><Input id="a-from" type="date" name="from" defaultValue={f.from ?? ""} /></Field>
            <Field><FieldLabel htmlFor="a-to">To</FieldLabel><Input id="a-to" type="date" name="to" defaultValue={f.to ?? ""} /></Field>
            <div className="flex gap-2">
              {canRestricted && (
                <NativeSelect name="restricted" defaultValue={f.restricted ?? ""} aria-label="Restricted events">
                  <option value="">All events</option>
                  <option value="only">Restricted only</option>
                  <option value="exclude">Exclude restricted</option>
                </NativeSelect>
              )}
              <Button type="submit">Filter</Button>
            </div>
          </form>
          {!canRestricted && <p className="mt-3 text-xs text-muted-foreground">Restricted safeguarding access events are hidden — they are visible only to the designated safeguarding lead.</p>}
        </CardContent>
      </Card>
      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">When</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Record</TableHead>
                <TableHead className="pr-4">Summary</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.length === 0 && <TableRow><TableCell colSpan={5} className="py-10 text-center text-muted-foreground">No events match these filters.</TableCell></TableRow>}
              {events.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="pl-4 whitespace-nowrap text-sm">{formatDateTime(e.createdAt)}</TableCell>
                  <TableCell className="text-sm">
                    {e.actor?.name ?? (e.source === "automation" ? "System" : "—")}
                    {e.actorRole && <div className="text-xs text-muted-foreground">{e.actorRole.toLowerCase().replace(/_/g, " ").replace(/,/g, ", ")}</div>}
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-xs">{e.action}</span>
                    {e.restricted && <Badge variant="outline" className="ml-1.5 gap-1 border-destructive/30 text-destructive"><LockIcon className="size-3" /> Restricted</Badge>}
                  </TableCell>
                  <TableCell className="text-sm">{e.entityType}{e.entityId && <div className="font-mono text-xs text-muted-foreground">{e.entityId.slice(0, 10)}…</div>}</TableCell>
                  <TableCell className="pr-4 text-sm">{e.summary}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{total} event{total === 1 ? "" : "s"} · page {page} of {pages}</span>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" disabled={page <= 1} aria-disabled={page <= 1}>
            {page > 1 ? <Link href={qs(page - 1)}>Previous</Link> : <span>Previous</span>}
          </Button>
          <Button asChild variant="outline" size="sm" aria-disabled={page >= pages}>
            {page < pages ? <Link href={qs(page + 1)}>Next</Link> : <span>Next</span>}
          </Button>
        </div>
      </div>
    </div>
  )
}
