"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  BookOpenIcon, CalendarDaysIcon, ChartColumnIcon, ClipboardCheckIcon, FileTextIcon, HistoryIcon,
  HouseIcon, HousePlusIcon, InboxIcon, MapIcon, MessageSquareIcon, PoundSterlingIcon, SettingsIcon,
  ShieldCheckIcon, SproutIcon, UsersIcon,
} from "lucide-react"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail,
} from "@/components/ui/sidebar"
import { Logo } from "@/components/brand/logo"
import type { NavGroup } from "./nav"

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  home: HouseIcon, inbox: InboxIcon, calendar: CalendarDaysIcon, users: UsersIcon, "home-heart": HousePlusIcon,
  sprout: SproutIcon, map: MapIcon, book: BookOpenIcon, clipboard: ClipboardCheckIcon, "file-text": FileTextIcon,
  message: MessageSquareIcon, pound: PoundSterlingIcon, shield: ShieldCheckIcon, chart: ChartColumnIcon,
  settings: SettingsIcon, history: HistoryIcon,
}

export function AppSidebar({ nav, badges }: { nav: NavGroup[]; badges: Record<string, number> }) {
  const pathname = usePathname()
  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href))
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <Link href="/app" className="flex items-center gap-2 rounded-md px-1 py-1.5 group-data-[collapsible=icon]:justify-center">
          <span className="group-data-[collapsible=icon]:hidden"><Logo /></span>
          <span className="hidden group-data-[collapsible=icon]:block"><Logo compact /></span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {nav.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const Icon = ICONS[item.icon] ?? HouseIcon
                const badge = badges[item.href]
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive(item.href)} tooltip={item.title} size="default">
                      <Link href={item.href}>
                        <Icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                    {badge ? <SidebarMenuBadge aria-label={`${badge} need attention`}>{badge}</SidebarMenuBadge> : null}
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <p className="px-2 pb-1 text-[0.7rem] leading-snug text-muted-foreground group-data-[collapsible=icon]:hidden">
          Child in immediate danger? Call <strong>999</strong>. Follow the written safeguarding procedure.
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
