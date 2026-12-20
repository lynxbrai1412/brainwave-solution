"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CATEGORY_LABEL } from "../_types"

const ANY = "__any"

export function ThreadFilters({ staff }: { staff: { id: string; name: string }[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(sp.toString())
    if (v === ANY) p.delete(k)
    else p.set(k, v)
    router.push(`${pathname}?${p.toString()}`)
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Select value={sp.get("category") ?? ANY} onValueChange={(v) => set("category", v)}>
        <SelectTrigger size="sm" className="w-44" aria-label="Category"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>All topics</SelectItem>
          {Object.entries(CATEGORY_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={sp.get("owner") ?? ANY} onValueChange={(v) => set("owner", v)}>
        <SelectTrigger size="sm" className="w-44" aria-label="Owner"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Anyone</SelectItem>
          <SelectItem value="me">Assigned to me</SelectItem>
          <SelectItem value="none">Unassigned</SelectItem>
          {staff.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}
