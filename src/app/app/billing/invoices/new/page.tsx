import { db } from "@/lib/db"
import { requireStaff } from "@/lib/server/auth"
import { currentPrice } from "@/lib/server/pricing"
import { NewInvoiceForm } from "./new-invoice-form"

export default async function NewInvoicePage() {
  await requireStaff("OWNER", "FINANCE")
  const [guardians, trial, lower, upper] = await Promise.all([
    db.guardian.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }] }),
    currentPrice("TRIAL"),
    currentPrice("LOWER_HOURLY"),
    currentPrice("UPPER_HOURLY"),
  ])
  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold">New manual invoice</h2>
        <p className="text-sm text-muted-foreground">For one-off charges. Session invoices are created automatically when enrolments are accepted. Prices shown are the current effective rates.</p>
      </div>
      <NewInvoiceForm
        guardians={guardians.map((g) => ({ id: g.id, label: `${g.firstName} ${g.lastName} — ${g.email}` }))}
        presets={[
          { label: "Trial session", unitPence: trial.amountPence },
          { label: "Hour, Reception–Y2", unitPence: lower.amountPence },
          { label: "Hour, Y3–Y6", unitPence: upper.amountPence },
        ]}
      />
    </div>
  )
}
