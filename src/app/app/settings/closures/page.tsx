import { CalendarOffIcon, PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { EmptyState } from "@/components/app/empty"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { addClosureAction, cancelClosureSessionsAction, deleteClosureAction } from "../actions"

export default async function ClosuresPage() {
  await requireStaff("OWNER")
  const closures = await db.closure.findMany({ orderBy: { startDate: "desc" } })
  const counts = await Promise.all(
    closures.map(async (c) => {
      const [scheduled, booked] = await Promise.all([
        db.occurrence.count({ where: { status: "SCHEDULED", startsAt: { gte: c.startDate, lte: c.endDate } } }),
        db.booking.count({ where: { status: { in: ["CONFIRMED", "HELD"] }, occurrence: { status: "SCHEDULED", startsAt: { gte: c.startDate, lte: c.endDate } } } }),
      ])
      return { scheduled, booked }
    }),
  )
  const now = new Date()
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">School holidays, bank holidays and ad-hoc closures. New recurring sessions skip these dates automatically. Sessions that already exist inside a closure must be cancelled so families are notified and credited once.</p>
        <ActionDialog trigger={<Button><PlusIcon /> Add closure</Button>} title="Add a closure" action={addClosureAction} submitLabel="Add closure">
          <div className="grid grid-cols-2 gap-3">
            <Field><FieldLabel htmlFor="cl-s">From</FieldLabel><Input id="cl-s" name="startDate" type="date" required /></Field>
            <Field><FieldLabel htmlFor="cl-e">To (inclusive)</FieldLabel><Input id="cl-e" name="endDate" type="date" /></Field>
          </div>
          <Field><FieldLabel htmlFor="cl-r">Reason</FieldLabel><Input id="cl-r" name="reason" placeholder="e.g. February half term" required /></Field>
        </ActionDialog>
      </div>
      {closures.length === 0 ? (
        <EmptyState icon={<CalendarOffIcon />} title="No closures" description="Add term breaks and bank holidays." />
      ) : (
        <div className="space-y-2">
          {closures.map((c, i) => {
            const past = c.endDate < now
            const { scheduled, booked } = counts[i]!
            return (
              <Card key={c.id} className="py-4">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
                  <div>
                    <div className="font-medium">{c.reason}</div>
                    <div className="text-sm text-muted-foreground">{formatDate(c.startDate)}{formatDate(c.startDate) !== formatDate(c.endDate) && ` – ${formatDate(c.endDate)}`}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {past ? <StatusBadge status="CLOSED" label="Past" /> : scheduled > 0 ? (
                      <ActionDialog
                        trigger={<Button size="sm" variant="outline">Cancel {scheduled} affected session{scheduled === 1 ? "" : "s"}</Button>}
                        title="Cancel sessions inside this closure?"
                        description={<p>{scheduled} scheduled session(s) with {booked} active booking(s) will be cancelled. Paid bookings receive account credit once, and each family is notified separately.</p>}
                        action={cancelClosureSessionsAction}
                        submitLabel="Cancel sessions"
                        destructive
                      >
                        <input type="hidden" name="closureId" value={c.id} />
                      </ActionDialog>
                    ) : <StatusBadge status="ACTIVE" label="No sessions affected" />}
                    <ActionDialog trigger={<Button size="sm" variant="ghost">Remove</Button>} title="Remove closure?" description="Sessions already cancelled stay cancelled; new occurrences may be generated for these dates." action={deleteClosureAction} submitLabel="Remove" destructive>
                      <input type="hidden" name="closureId" value={c.id} />
                    </ActionDialog>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
