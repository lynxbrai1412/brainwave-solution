import Link from "next/link"
import type { OutboxStatus } from "@/generated/prisma/enums"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDateTime } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { replayOutboxAction } from "../actions"
import { RunPanel } from "./run-panel"

const FILTERS = ["ALL", "PENDING", "SENT", "FAILED", "DEAD"] as const

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff("OWNER")
  const sp = await searchParams
  const status = (FILTERS as readonly string[]).includes(sp.status ?? "") ? sp.status! : "ALL"
  const [events, counts, lastRun] = await Promise.all([
    db.outboxEvent.findMany({ where: status === "ALL" ? {} : { status: status as OutboxStatus }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.outboxEvent.groupBy({ by: ["status"], _count: true }),
    db.auditEvent.findFirst({ where: { action: "automation.run" }, orderBy: { createdAt: "desc" } }),
  ])
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0
  return (
    <div className="space-y-6">
      <RunPanel />
      <p className="text-sm text-muted-foreground">Last automation run: {lastRun ? formatDateTime(lastRun.createdAt) : "never"}.</p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Outbox — notifications</CardTitle>
          <CardDescription>Messages are written with the change that caused them and delivered by the worker. Failed messages retry with backoff; after 5 attempts they are dead-lettered for manual replay. Subjects never contain sensitive details.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 px-0">
          <div className="flex flex-wrap gap-1.5 px-6">
            {FILTERS.map((f) => (
              <Button key={f} asChild size="sm" variant={status === f ? "default" : "outline"} className="h-8 rounded-full">
                <Link href={`/app/settings/automations?status=${f}`}>{f === "ALL" ? "All" : f.charAt(0) + f.slice(1).toLowerCase()}{f !== "ALL" && ` (${count(f)})`}</Link>
              </Button>
            ))}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Created</TableHead>
                <TableHead>Template</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead className="hidden lg:table-cell">Subject</TableHead>
                <TableHead>Attempts</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-6" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {events.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No messages in this view.</TableCell></TableRow>}
              {events.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="pl-6 whitespace-nowrap">{formatDateTime(e.createdAt)}</TableCell>
                  <TableCell className="font-mono text-xs">{e.template}</TableCell>
                  <TableCell className="max-w-48 truncate">{e.recipient}</TableCell>
                  <TableCell className="hidden max-w-72 truncate lg:table-cell" title={e.body ?? ""}>{e.subject}</TableCell>
                  <TableCell className="tabular-nums">{e.attempts}</TableCell>
                  <TableCell>
                    <StatusBadge status={e.status} />
                    {e.lastError && <div className="mt-1 max-w-48 truncate text-xs text-destructive" title={e.lastError}>{e.lastError}</div>}
                    {e.sentAt && <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(e.sentAt)}</div>}
                  </TableCell>
                  <TableCell className="pr-6 text-right">
                    {(e.status === "FAILED" || e.status === "DEAD") && (
                      <ActionForm action={replayOutboxAction}>
                        <input type="hidden" name="eventId" value={e.id} />
                        <SubmitButton size="sm" variant="outline">Replay</SubmitButton>
                      </ActionForm>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
