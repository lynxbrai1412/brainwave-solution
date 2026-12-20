"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"

/** Horizontal section navigation (shared by billing, safeguarding and settings). */
export function SubNav({ items, root }: { items: { href: string; label: string }[]; root: string }) {
  const pathname = usePathname()
  const active = (href: string) => (href === root ? pathname === root : pathname.startsWith(href))
  return (
    <nav aria-label="Section" className="no-print -mx-1 mb-6 flex gap-1 overflow-x-auto border-b pb-px">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={active(i.href) ? "page" : undefined}
          className={cn(
            "whitespace-nowrap rounded-t-md border-b-2 px-3 py-2 text-sm font-medium transition-colors",
            active(i.href)
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  )
}
