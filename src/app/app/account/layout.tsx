import { requireStaff } from "@/lib/server/auth"
import { PageHeader } from "@/components/app/page-header"
import { SubNav } from "../billing/_components/sub-nav"

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  await requireStaff()
  return (
    <div className="space-y-6">
      <PageHeader title="My account" description="Your profile, password and two-step verification." />
      <SubNav root="/app/account" items={[{ href: "/app/account", label: "Profile & password" }, { href: "/app/account/security", label: "Two-step verification" }]} />
      {children}
    </div>
  )
}
