import { addDays } from "date-fns"
import { PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDate } from "@/lib/format"
import { toISODateLondon } from "@/lib/time"
import { ROLE_LABEL, STAFF_ROLES } from "@/lib/constants"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { logRestrictedView, STAFF_CHECK_TYPES } from "../_lib/shared"
import { saveStaffCheckAction } from "../actions"

function CheckDialog({ userId, staff, type }: { userId?: string; staff: { id: string; name: string }[]; type?: string }) {
  return (
    <ActionDialog
      trigger={<Button size="sm" variant={type ? "outline" : "default"}><PlusIcon /> {type ? "Renew" : "Record check"}</Button>}
      title={type ? "Record renewal" : "Record a suitability check"}
      description="Store the verification reference only. Do not upload or keep copies of DBS certificates."
      action={saveStaffCheckAction}
      submitLabel="Save"
    >
      {userId ? <input type="hidden" name="userId" value={userId} /> : (
        <Field>
          <FieldLabel htmlFor="sc-user">Staff member</FieldLabel>
          <Select name="userId" required>
            <SelectTrigger id="sc-user"><SelectValue placeholder="Choose" /></SelectTrigger>
            <SelectContent>{staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor="sc-type">Check</FieldLabel>
        <Select name="type" defaultValue={type ?? "DBS_ENHANCED"}>
          <SelectTrigger id="sc-type"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(STAFF_CHECK_TYPES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field><FieldLabel htmlFor="sc-ref">Reference</FieldLabel><Input id="sc-ref" name="reference" placeholder="e.g. Update Service check, certificate number last 4" /><FieldDescription>Minimal reference — no certificate copy.</FieldDescription></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field><FieldLabel htmlFor="sc-v">Verified on</FieldLabel><Input id="sc-v" name="verifiedAt" type="date" defaultValue={toISODateLondon(new Date())} required /></Field>
        <Field><FieldLabel htmlFor="sc-e">Renew by</FieldLabel><Input id="sc-e" name="expiresAt" type="date" /></Field>
      </div>
      <Field><FieldLabel htmlFor="sc-n">Notes</FieldLabel><Textarea id="sc-n" name="notes" rows={2} /></Field>
    </ActionDialog>
  )
}

export default async function StaffChecksPage() {
  const user = await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  await logRestrictedView(user, "staff suitability checks")
  const staff = await db.user.findMany({
    where: { roles: { hasSome: STAFF_ROLES }, active: true },
    include: { staffChecks: { orderBy: { verifiedAt: "desc" } } },
    orderBy: { name: "asc" },
  })
  const now = new Date()
  const soon = addDays(now, 45)
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Teaching staff must hold a current enhanced DBS check and safeguarding training. An expired required check should block assignment to groups under the safeguarding policy.</p>
        <CheckDialog staff={staff.map((s) => ({ id: s.id, name: s.name }))} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {staff.map((s) => {
          const latest = new Map<string, (typeof s.staffChecks)[number]>()
          for (const c of s.staffChecks) if (!latest.has(c.type)) latest.set(c.type, c)
          const teaches = s.roles.includes("INSTRUCTOR")
          const missing = teaches ? ["DBS_ENHANCED", "SAFEGUARDING_TRAINING"].filter((t) => !latest.has(t)) : []
          return (
            <Card key={s.id}>
              <CardHeader>
                <CardTitle className="text-base">{s.name}</CardTitle>
                <CardDescription>{s.roles.map((r) => ROLE_LABEL[r]).join(" · ")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {missing.map((t) => (
                  <div key={t} className="flex items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm">
                    <span>{STAFF_CHECK_TYPES[t]}</span>
                    <StatusBadge status="FAILED" label="Missing — required" />
                  </div>
                ))}
                {[...latest.values()].map((c) => {
                  const expired = !!c.expiresAt && c.expiresAt <= now
                  const expiring = !!c.expiresAt && !expired && c.expiresAt <= soon
                  return (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
                      <div>
                        <div className="font-medium">{STAFF_CHECK_TYPES[c.type] ?? c.type}</div>
                        <div className="text-xs text-muted-foreground">Verified {formatDate(c.verifiedAt)}{c.reference ? ` · ${c.reference}` : ""}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          status={expired ? "EXPIRED" : expiring ? "PENDING" : "ACTIVE"}
                          tone={expired ? "danger" : expiring ? "warning" : "success"}
                          label={c.expiresAt ? `${expired ? "Expired" : "Renew by"} ${formatDate(c.expiresAt)}` : "No expiry"}
                        />
                        {(expired || expiring) && <CheckDialog userId={s.id} staff={[]} type={c.type} />}
                      </div>
                    </div>
                  )
                })}
                {latest.size === 0 && missing.length === 0 && <p className="text-sm text-muted-foreground">No checks recorded.</p>}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
