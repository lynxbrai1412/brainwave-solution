import Link from "next/link"
import { DownloadIcon, PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDate } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { StatusBadge } from "@/components/app/status-badge"
import { EmptyState } from "@/components/app/empty"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { logRestrictedView } from "../_lib/shared"
import { logDataRequestAction, updateDataRequestAction } from "../actions"

const TYPE_LABEL: Record<string, string> = { ACCESS: "Access (copy of data)", RECTIFICATION: "Correction", RESTRICTION: "Restrict processing", ERASURE: "Erasure", PORTABILITY: "Portability" }
const STATUS_TONE: Record<string, "info" | "warning" | "success" | "neutral"> = { RECEIVED: "info", IN_PROGRESS: "warning", COMPLETED: "success", REFUSED: "neutral" }

export default async function DataRequestsPage() {
  const user = await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  await logRestrictedView(user, "data protection requests")
  const [requests, guardians] = await Promise.all([
    db.dataRequest.findMany({ include: { guardian: true }, orderBy: [{ resolvedAt: { sort: "desc", nulls: "first" } }, { dueAt: "asc" }] }),
    db.guardian.findMany({ orderBy: { lastName: "asc" } }),
  ])
  const now = new Date()
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Verify the requester&apos;s authority before acting. Requests are normally due within one month. Conflicting guardian rights, safeguarding material or third-party information must be reviewed — never auto-disclosed.</p>
        <ActionDialog trigger={<Button size="sm"><PlusIcon /> Log request</Button>} title="Log a data protection request" description="Use for requests received by phone, email or in person." action={logDataRequestAction} submitLabel="Log request">
          <Field>
            <FieldLabel htmlFor="dr-g">Guardian</FieldLabel>
            <Select name="guardianId" required>
              <SelectTrigger id="dr-g"><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>{guardians.map((g) => <SelectItem key={g.id} value={g.id}>{g.firstName} {g.lastName}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="dr-t">Type</FieldLabel>
            <Select name="type" defaultValue="ACCESS">
              <SelectTrigger id="dr-t"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(TYPE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field><FieldLabel htmlFor="dr-d">Details</FieldLabel><Textarea id="dr-d" name="details" rows={3} /></Field>
        </ActionDialog>
      </div>
      {requests.length === 0 ? (
        <EmptyState title="No data protection requests" description="Requests made from the parent portal or logged here will appear in this queue." />
      ) : (
        <div className="space-y-3">
          {requests.map((r) => {
            const open = r.status === "RECEIVED" || r.status === "IN_PROGRESS"
            const overdue = open && r.dueAt < now
            return (
              <Card key={r.id} className="py-4">
                <CardContent className="flex flex-col gap-3 px-4 md:flex-row md:items-start md:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{TYPE_LABEL[r.type]}</span>
                      <StatusBadge status={r.status} tone={STATUS_TONE[r.status]} label={r.status.replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase())} />
                      {overdue && <StatusBadge status="OVERDUE" label="Overdue" />}
                    </div>
                    <p className="text-sm text-muted-foreground">{r.guardian.firstName} {r.guardian.lastName} · received {formatDate(r.createdAt)} · due {formatDate(r.dueAt)}</p>
                    {r.details && <p className="text-sm">{r.details}</p>}
                    {r.resolution && <p className="text-sm text-muted-foreground">Resolution: {r.resolution}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(r.type === "ACCESS" || r.type === "PORTABILITY") && (
                      <Button asChild size="sm" variant="outline"><Link href={`/app/safeguarding/data-requests/${r.id}/export`} prefetch={false}><DownloadIcon /> Export data</Link></Button>
                    )}
                    <ActionDialog trigger={<Button size="sm" variant={open ? "default" : "outline"}>Update</Button>} title="Update request" description="Record the outcome and rationale. Erasure exceptions (safeguarding, legal obligations) must be explained." action={updateDataRequestAction} submitLabel="Save">
                      <input type="hidden" name="requestId" value={r.id} />
                      <Field>
                        <FieldLabel htmlFor={`st-${r.id}`}>Status</FieldLabel>
                        <Select name="status" defaultValue={r.status}>
                          <SelectTrigger id={`st-${r.id}`}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="RECEIVED">Received</SelectItem>
                            <SelectItem value="IN_PROGRESS">In progress</SelectItem>
                            <SelectItem value="COMPLETED">Completed</SelectItem>
                            <SelectItem value="REFUSED">Refused (with reason)</SelectItem>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field><FieldLabel htmlFor={`res-${r.id}`}>Resolution / rationale</FieldLabel><Textarea id={`res-${r.id}`} name="resolution" rows={3} defaultValue={r.resolution ?? ""} /></Field>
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
