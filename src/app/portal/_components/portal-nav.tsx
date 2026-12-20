"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { CalendarDaysIcon, HouseIcon, MessageSquareIcon, PoundSterlingIcon, SproutIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export const PORTAL_NAV = [
  { title: "Home", href: "/portal", icon: HouseIcon },
  { title: "Bookings", href: "/portal/bookings", icon: CalendarDaysIcon },
  { title: "Progress", href: "/portal/progress", icon: SproutIcon },
  { title: "Payments", href: "/portal/payments", icon: PoundSterlingIcon },
  { title: "Messages", href: "/portal/messages", icon: MessageSquareIcon },
]

function useActive() {
  const pathname = usePathname()
  return (href: string) =>
    href === "/portal"
      ? pathname === "/portal"
      : href === "/portal/progress"
        ? pathname.startsWith("/portal/progress") || pathname.startsWith("/portal/children") || pathname.startsWith("/portal/reports")
        : pathname.startsWith(href)
}

export function DesktopNav() {
  const isActive = useActive()
  return (
    <nav aria-label="Portal" className="hidden items-center gap-1 md:flex">
      {PORTAL_NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n.href) ? "page" : undefined}
          className={cn(
            "rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
            isActive(n.href) && "bg-accent text-accent-foreground",
          )}
        >
          {n.title}
        </Link>
      ))}
    </nav>
  )
}

export function MobileTabBar({ unread }: { unread?: number }) {
  const isActive = useActive()
  return (
    <nav
      aria-label="Portal"
      className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {PORTAL_NAV.map((n) => {
        const Icon = n.icon
        const active = isActive(n.href)
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-medium text-muted-foreground",
              active && "text-primary",
            )}
          >
            <Icon className="size-5" />
            {n.title}
            {n.href === "/portal/messages" && unread ? (
              <span className="absolute top-1.5 right-[calc(50%-1.25rem)] rounded-full bg-primary px-1.5 text-[0.6rem] text-primary-foreground">{unread}</span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}
