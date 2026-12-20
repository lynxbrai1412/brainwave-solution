import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { SubNav } from "./_components/sub-nav"

export const metadata = { title: "Billing" }

export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  await requireStaff("OWNER", "FINANCE")
  return (
    <div>
      <div className="no-print">
        <PageHeader title="Billing & finance" description="Invoices, payments, credits and daily reconciliation. Booking, invoice, payment and refund records are kept separately." />
        <SubNav
          root="/app/billing"
          items={[
            { href: "/app/billing", label: "Invoices" },
            { href: "/app/billing/payments", label: "Payments" },
            { href: "/app/billing/reconciliation", label: "Reconciliation" },
            { href: "/app/billing/credits", label: "Credits" },
            { href: "/app/billing/prices", label: "Price list" },
          ]}
        />
      </div>
      {children}
    </div>
  )
}
