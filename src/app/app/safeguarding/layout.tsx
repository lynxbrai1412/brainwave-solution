import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { SubNav } from "../billing/_components/sub-nav"

export const metadata = { title: "Safeguarding" }

export default async function SafeguardingLayout({ children }: { children: React.ReactNode }) {
  await requireStaff("OWNER", "SAFEGUARDING_LEAD")
  return (
    <div>
      <PageHeader
        title="Safeguarding & governance"
        description="Restricted to the designated safeguarding lead and owner. Every view here is recorded in a separate restricted audit trail."
      />
      <SubNav
        root="/app/safeguarding"
        items={[
          { href: "/app/safeguarding", label: "Overview" },
          { href: "/app/safeguarding/incidents", label: "Incidents & concerns" },
          { href: "/app/safeguarding/readiness", label: "Session readiness" },
          { href: "/app/safeguarding/staff", label: "Staff suitability" },
          { href: "/app/safeguarding/data-requests", label: "Data requests" },
        ]}
      />
      {children}
    </div>
  )
}
