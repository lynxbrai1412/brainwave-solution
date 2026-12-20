import { GiftIcon } from "lucide-react"
import { db } from "@/lib/db"
import { hasRole, requireStaff } from "@/lib/server/auth"
import { formatDate, formatGBP } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionDialog } from "../_components/action-dialog"
import { grantGoodwillCreditAction } from "../actions"

export default async function CreditsPage() {
  const user = await requireStaff("OWNER", "FINANCE")
  const [credits, guardians] = await Promise.all([
    db.credit.findMany({ include: { guardian: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.guardian.findMany({ orderBy: { lastName: "asc" } }),
  ])
  const now = new Date()
  const available = credits.filter((c) => !c.expiresAt || c.expiresAt > now).reduce((s, c) => s + Math.max(0, c.amountPence - c.usedPence), 0)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Unexpired credit outstanding: <strong className="text-foreground">{formatGBP(available)}</strong>. Credit is spent oldest-first and can only be used once.</p>
        {hasRole(user, "OWNER") ? (
          <ActionDialog trigger={<Button size="sm"><GiftIcon /> Grant goodwill credit</Button>} title="Grant goodwill credit" description="Exceptional goodwill needs owner approval and is recorded in the audit log." action={grantGoodwillCreditAction} submitLabel="Grant credit">
            <Field>
              <FieldLabel htmlFor="gc-g">Family</FieldLabel>
              <Select name="guardianId" required>
                <SelectTrigger id="gc-g"><SelectValue placeholder="Choose a guardian" /></SelectTrigger>
                <SelectContent>{guardians.map((g) => <SelectItem key={g.id} value={g.id}>{g.firstName} {g.lastName}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field><FieldLabel htmlFor="gc-a">Amount (£)</FieldLabel><Input id="gc-a" name="amount" inputMode="decimal" required /></Field>
            <Field><FieldLabel htmlFor="gc-r">Reason</FieldLabel><Textarea id="gc-r" name="reason" rows={2} required /></Field>
            <Field><FieldLabel htmlFor="gc-e">Expires (optional)</FieldLabel><Input id="gc-e" name="expiresAt" type="date" /><FieldDescription>Leave blank for no expiry.</FieldDescription></Field>
          </ActionDialog>
        ) : (
          <p className="text-xs text-muted-foreground">Goodwill credit requires the owner.</p>
        )}
      </div>
      <Card className="py-0">
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Granted</TableHead>
                <TableHead>Guardian</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead className="text-right">Remaining</TableHead>
                <TableHead className="pr-4">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {credits.length === 0 && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground">No account credit has been granted yet.</TableCell></TableRow>}
              {credits.map((c) => {
                const remaining = Math.max(0, c.amountPence - c.usedPence)
                const expired = !!c.expiresAt && c.expiresAt <= now
                return (
                  <TableRow key={c.id}>
                    <TableCell className="pl-4">{formatDate(c.createdAt)}</TableCell>
                    <TableCell>{c.guardian.firstName} {c.guardian.lastName}</TableCell>
                    <TableCell className="max-w-xs truncate" title={c.reason}>{c.reason}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatGBP(c.amountPence)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatGBP(c.usedPence)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatGBP(remaining)}</TableCell>
                    <TableCell className="pr-4">
                      {remaining === 0 ? <StatusBadge status="COMPLETED" label="Used" /> : expired ? <StatusBadge status="EXPIRED" label="Expired" /> : <StatusBadge status="ACTIVE" label={c.expiresAt ? `Until ${formatDate(c.expiresAt)}` : "Available"} />}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
