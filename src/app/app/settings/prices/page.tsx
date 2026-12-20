import { PlusIcon } from "lucide-react"
import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { formatDate, formatGBP } from "@/lib/format"
import { toISODateLondon } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { StatusBadge } from "@/components/app/status-badge"
import { ActionDialog } from "../../billing/_components/action-dialog"
import { addPriceRuleAction } from "../actions"

export default async function PricesSettingsPage() {
  await requireStaff("OWNER")
  const rules = await db.priceRule.findMany({ orderBy: [{ code: "asc" }, { effectiveFrom: "desc" }] })
  const now = new Date()
  const codes = ["TRIAL", "LOWER_HOURLY", "UPPER_HOURLY"]
  const tomorrow = toISODateLondon(new Date(now.getTime() + 86400_000))
  return (
    <div className="max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">Prices are effective-dated. A new price applies to bookings made for sessions on or after its start date; existing bookings and issued invoices keep their original price snapshot. Give families notice before increases.</p>
        <ActionDialog
          trigger={<Button><PlusIcon /> Schedule price change</Button>}
          title="Schedule a price change"
          description={<><p>The current price for this product will end the day the new one starts.</p><p>This does not change any existing booking, invoice or accepted enrolment rate.</p></>}
          action={addPriceRuleAction}
          submitLabel="Confirm new price"
        >
          <Field>
            <FieldLabel htmlFor="pr-code">Product</FieldLabel>
            <Select name="code" defaultValue="UPPER_HOURLY">
              <SelectTrigger id="pr-code"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="TRIAL">Trial session (flat, per session)</SelectItem>
                <SelectItem value="LOWER_HOURLY">Reception–Year 2 (per child per hour)</SelectItem>
                <SelectItem value="UPPER_HOURLY">Year 3–Year 6 (per child per hour)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field><FieldLabel htmlFor="pr-amt">New price (£)</FieldLabel><Input id="pr-amt" name="amount" inputMode="decimal" required /></Field>
          <Field><FieldLabel htmlFor="pr-from">Effective from</FieldLabel><Input id="pr-from" name="effectiveFrom" type="date" min={tomorrow} defaultValue={tomorrow} required /><FieldDescription>Europe/London date.</FieldDescription></Field>
        </ActionDialog>
      </div>
      {codes.map((code) => {
        const list = rules.filter((r) => r.code === code)
        return (
          <Card key={code}>
            <CardHeader><CardTitle className="text-base">{list[0]?.label ?? code}</CardTitle><CardDescription>{code}</CardDescription></CardHeader>
            <CardContent className="space-y-2">
              {list.map((r) => {
                const live = r.effectiveFrom <= now && (!r.effectiveTo || r.effectiveTo > now)
                const future = r.effectiveFrom > now
                return (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                    <span className="text-muted-foreground">{formatDate(r.effectiveFrom)} – {r.effectiveTo ? formatDate(r.effectiveTo) : "open"}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-base font-semibold tabular-nums">{formatGBP(r.amountPence)}</span>
                      <StatusBadge status={live ? "ACTIVE" : future ? "SCHEDULED" : "CLOSED"} label={live ? "Current" : future ? "Scheduled" : "Ended"} />
                    </div>
                  </div>
                )
              })}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
