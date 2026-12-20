"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { SearchIcon } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/** URL-driven filters: preserves filter position on return (UX interaction rules). */
export function FilterBar({ search = true, searchPlaceholder = "Search…", selects = [] }: {
  search?: boolean
  searchPlaceholder?: string
  selects?: { name: string; label: string; options: { value: string; label: string }[] }[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const [q, setQ] = React.useState(sp.get("q") ?? "")

  const update = React.useCallback((key: string, value: string | null) => {
    const next = new URLSearchParams(sp.toString())
    if (value && value !== "all") next.set(key, value)
    else next.delete(key)
    router.replace(`${pathname}${next.toString() ? `?${next}` : ""}`, { scroll: false })
  }, [pathname, router, sp])

  React.useEffect(() => {
    const t = setTimeout(() => {
      if ((sp.get("q") ?? "") !== q) update("q", q || null)
    }, 250)
    return () => clearTimeout(t)
  }, [q, sp, update])

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      {search && (
        <div className="relative sm:w-72">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} className="pl-8" aria-label={searchPlaceholder} />
        </div>
      )}
      {selects.map((s) => (
        <Select key={s.name} value={sp.get(s.name) ?? "all"} onValueChange={(v) => update(s.name, v)}>
          <SelectTrigger className="sm:w-44" aria-label={s.label}><SelectValue placeholder={s.label} /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All {s.label.toLowerCase()}</SelectItem>
            {s.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      ))}
    </div>
  )
}
