import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { SubNav } from "../billing/_components/sub-nav"

export const metadata = { title: "Settings" }

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  await requireStaff("OWNER")
  return (
    <div>
      <PageHeader title="Settings" description="Configure prices, policies, term dates, people and automations. Every change is audited." />
      <SubNav
        root="/app/settings"
        items={[
          { href: "/app/settings", label: "Operating policies" },
          { href: "/app/settings/prices", label: "Prices" },
          { href: "/app/settings/closures", label: "Term dates & closures" },
          { href: "/app/settings/policies", label: "Policy documents" },
          { href: "/app/settings/users", label: "Users & roles" },
          { href: "/app/settings/locations", label: "Locations & rooms" },
          { href: "/app/settings/automations", label: "Automations & outbox" },
        ]}
      />
      {children}
    </div>
  )
}
