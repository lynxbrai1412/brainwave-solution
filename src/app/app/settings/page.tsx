import { requireStaff } from "@/lib/server/auth"
import { getSettings } from "@/lib/server/settings"
import { DAY_LABEL } from "@/lib/constants"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { saveSettingsAction } from "./actions"

type Def = { key: string; label: string; help: string; suffix?: string; type?: "number" | "text" | "time" }

const GROUPS: { title: string; description: string; fields: Def[] }[] = [
  {
    title: "Bookings & trials",
    description: "How seat holds and trial sessions behave. The four-child cap is fixed and cannot be changed here.",
    fields: [
      { key: "trialHoldMinutes", label: "Trial seat hold", help: "How long a seat is held while a family completes checkout. Unpaid holds are released automatically.", suffix: "minutes" },
      { key: "trialDurationMins", label: "Trial session length", help: "Shown to families before they pay.", suffix: "minutes" },
      { key: "waitlistOfferHours", label: "Waitlist offer expiry", help: "An offered seat passes to the next eligible family after this.", suffix: "hours" },
    ],
  },
  {
    title: "Cancellations & make-ups",
    description: "Proposed policy settings — confirm with the owner and check statutory rights.",
    fields: [
      { key: "cancellationWindowHours", label: "Cancellation notice for credit", help: "Cancelling at least this long before a paid session earns make-up credit.", suffix: "hours" },
      { key: "makeUpExpiryDays", label: "Make-up credit expiry", help: "Credit from in-time cancellations expires after this.", suffix: "days" },
    ],
  },
  {
    title: "Communication",
    description: "Weekly report drafting and reminders.",
    fields: [
      { key: "reportCutoffTime", label: "Weekly report cut-off time", help: "Drafts are prepared after this time on the cut-off day (Europe/London).", type: "time" },
      { key: "reminderHoursBefore", label: "Session reminder", help: "Reminder sent to authorised guardians before each session.", suffix: "hours before" },
    ],
  },
  {
    title: "Invoicing & bank details",
    description: "Shown on invoices and receipts for bank transfer payments.",
    fields: [
      { key: "invoiceDueDays", label: "Invoice payment terms", help: "Days after issue that an invoice is due.", suffix: "days" },
      { key: "bankName", label: "Account name", help: "", type: "text" },
      { key: "bankSortCode", label: "Sort code", help: "Format 00-00-00", type: "text" },
      { key: "bankAccount", label: "Account number", help: "8 digits", type: "text" },
    ],
  },
]

export default async function OperatingPoliciesPage() {
  await requireStaff("OWNER")
  const s = (await getSettings()) as unknown as Record<string, string | number>
  return (
    <ActionForm action={saveSettingsAction} className="max-w-4xl space-y-6">
      {GROUPS.map((g) => (
        <Card key={g.title}>
          <CardHeader><CardTitle className="text-base">{g.title}</CardTitle><CardDescription>{g.description}</CardDescription></CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            {g.title === "Communication" && (
              <Field>
                <FieldLabel htmlFor="reportCutoffDay">Weekly report cut-off day</FieldLabel>
                <Select name="reportCutoffDay" defaultValue={String(s.reportCutoffDay)}>
                  <SelectTrigger id="reportCutoffDay"><SelectValue /></SelectTrigger>
                  <SelectContent>{DAY_LABEL.map((d, i) => <SelectItem key={d} value={String(i)}>{d}</SelectItem>)}</SelectContent>
                </Select>
                <FieldDescription>Reports for the week are queued for your approval after this day.</FieldDescription>
              </Field>
            )}
            {g.fields.map((f) => (
              <Field key={f.key}>
                <FieldLabel htmlFor={f.key}>{f.label}</FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id={f.key}
                    name={f.key}
                    type={f.type === "time" ? "time" : f.type === "text" ? "text" : "number"}
                    inputMode={f.type ? undefined : "numeric"}
                    defaultValue={String(s[f.key] ?? "")}
                    className={f.type ? "" : "max-w-28"}
                    required
                  />
                  {f.suffix && <span className="text-sm text-muted-foreground">{f.suffix}</span>}
                </div>
                {f.help && <FieldDescription>{f.help}</FieldDescription>}
              </Field>
            ))}
          </CardContent>
        </Card>
      ))}
      <div className="sticky bottom-4 flex justify-end">
        <SubmitButton size="lg" pendingText="Saving…">Save policies</SubmitButton>
      </div>
    </ActionForm>
  )
}
