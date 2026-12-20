import Link from "next/link"
import { Logo } from "@/components/brand/logo"
import { ThemeToggle } from "@/components/app/theme-toggle"
import { UserMenu } from "@/components/staff/user-menu"
import { requireGuardian } from "@/lib/server/auth"
import { YEAR_LABEL } from "@/lib/constants"
import { db } from "@/lib/db"
import { DesktopNav, MobileTabBar } from "./_components/portal-nav"
import { ChildSwitcher } from "./_components/child-switcher"
import { childName, familyLinks } from "./_lib/data"

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireGuardian()
  const links = await familyLinks(user.guardianId)
  const unread = await db.message.count({
    where: { readAt: null, authorId: { not: user.id }, thread: { guardianId: user.guardianId } },
  })
  return (
    <div className="min-h-svh bg-background">
      <header className="no-print sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link href="/portal" className="shrink-0" aria-label="Study Sprouts parent portal home">
            <span className="hidden sm:inline"><Logo /></span>
            <span className="sm:hidden"><Logo compact /></span>
          </Link>
          <DesktopNav />
          <div className="ml-auto flex items-center gap-1.5">
            <ChildSwitcher kids={links.map((l) => ({ id: l.learnerId, name: childName(l.learner), year: YEAR_LABEL[l.learner.yearGroup] }))} />
            <ThemeToggle />
            <UserMenu name={user.name} email={user.email} roleLabel="Parent / guardian" accountHref="/portal/account" />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pt-6 pb-28 sm:pt-8 md:pb-12">{children}</main>
      <MobileTabBar unread={unread} />
    </div>
  )
}
