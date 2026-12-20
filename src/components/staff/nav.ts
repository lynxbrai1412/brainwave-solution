import type { Role } from "@/generated/prisma/enums"

export type NavItem = { title: string; href: string; icon: string; roles?: Role[] }
export type NavGroup = { label: string; items: NavItem[] }

const TEACH: Role[] = ["OWNER", "INSTRUCTOR"]
const FAMILY: Role[] = ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD"]

export const STAFF_NAV: NavGroup[] = [
  {
    label: "Operate",
    items: [
      { title: "Today", href: "/app", icon: "home" },
      { title: "Enquiries", href: "/app/enquiries", icon: "inbox", roles: TEACH },
      { title: "Calendar", href: "/app/calendar", icon: "calendar", roles: TEACH },
      { title: "Groups", href: "/app/groups", icon: "users", roles: TEACH },
    ],
  },
  {
    label: "Families & learning",
    items: [
      { title: "Families", href: "/app/families", icon: "home-heart", roles: FAMILY },
      { title: "Learners", href: "/app/learners", icon: "sprout", roles: FAMILY },
      { title: "Curriculum", href: "/app/curriculum", icon: "map", roles: TEACH },
      { title: "Resources", href: "/app/resources", icon: "book", roles: TEACH },
      { title: "Assessments", href: "/app/assessments", icon: "clipboard", roles: TEACH },
    ],
  },
  {
    label: "Communicate",
    items: [
      { title: "Weekly reports", href: "/app/reports", icon: "file-text", roles: TEACH },
      { title: "Messages", href: "/app/messages", icon: "message", roles: FAMILY },
    ],
  },
  {
    label: "Govern",
    items: [
      { title: "Billing", href: "/app/billing", icon: "pound", roles: ["OWNER", "FINANCE"] },
      { title: "Safeguarding", href: "/app/safeguarding", icon: "shield", roles: ["OWNER", "SAFEGUARDING_LEAD"] },
      { title: "Analytics", href: "/app/analytics", icon: "chart", roles: ["OWNER"] },
      { title: "Settings", href: "/app/settings", icon: "settings", roles: ["OWNER"] },
      { title: "Audit log", href: "/app/audit", icon: "history", roles: ["OWNER"] },
    ],
  },
]

export function navFor(roles: Role[]): NavGroup[] {
  return STAFF_NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.roles || i.roles.some((r) => roles.includes(r))),
  })).filter((g) => g.items.length)
}
