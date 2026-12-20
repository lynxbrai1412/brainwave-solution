import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import { AppSidebar } from "@/components/staff/app-sidebar"
import { GlobalSearch } from "@/components/staff/global-search"
import { UserMenu } from "@/components/staff/user-menu"
import { ThemeToggle } from "@/components/app/theme-toggle"
import { navFor } from "@/components/staff/nav"
import { requireStaff, canSeeSafeguarding } from "@/lib/server/auth"
import { ROLE_LABEL } from "@/lib/constants"
import { db } from "@/lib/db"

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff()
  const [newEnquiries, reportsDue, openThreads, openIncidents] = await Promise.all([
    db.enquiry.count({ where: { status: "NEW" } }),
    db.weeklyReport.count({ where: { status: { in: ["AWAITING_APPROVAL", "FAILED"] } } }),
    db.thread.count({ where: { status: "OPEN", ...(canSeeSafeguarding(user) ? {} : { flaggedSafeguarding: false }) } }),
    canSeeSafeguarding(user) ? db.incident.count({ where: { status: { in: ["OPEN", "ACTION_REQUIRED"] } } }) : Promise.resolve(0),
  ])
  const badges: Record<string, number> = {
    "/app/enquiries": newEnquiries,
    "/app/reports": reportsDue,
    "/app/messages": openThreads,
    "/app/safeguarding": openIncidents,
  }
  return (
    <SidebarProvider>
      <AppSidebar nav={navFor(user.roles)} badges={badges} />
      <SidebarInset>
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-5" />
          <div className="flex-1"><GlobalSearch /></div>
          <ThemeToggle />
          <UserMenu
            name={user.name}
            email={user.email}
            roleLabel={user.roles.map((r) => ROLE_LABEL[r]).join(" · ")}
            securityHref="/app/account/security"
          />
        </header>
        <div id="content" className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  )
}
