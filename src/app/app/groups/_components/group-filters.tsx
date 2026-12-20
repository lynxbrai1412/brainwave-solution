"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { SUBJECTS, SUBJECT_LABEL } from "@/lib/constants"

export function GroupFilters({ isOwner }: { isOwner: boolean }) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp.toString())
    if (v === null || v === "ALL") next.delete(k)
    else next.set(k, v)
    router.replace(`${pathname}?${next.toString()}`, { scroll: false })
  }
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Select value={sp.get("subject") ?? "ALL"} onValueChange={(v) => set("subject", v)}>
        <SelectTrigger className="w-40" aria-label="Filter by subject"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All subjects</SelectItem>
          {SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={sp.get("status") ?? "ALL"} onValueChange={(v) => set("status", v)}>
        <SelectTrigger className="w-40" aria-label="Filter by status"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">Open &amp; closed</SelectItem>
          <SelectItem value="OPEN">Open</SelectItem>
          <SelectItem value="CLOSED">Closed</SelectItem>
          <SelectItem value="DRAFT">Draft</SelectItem>
        </SelectContent>
      </Select>
      {isOwner && (
        <div className="flex items-center gap-2">
          <Switch id="mine" checked={sp.get("mine") === "1"} onCheckedChange={(c) => set("mine", c ? "1" : null)} />
          <Label htmlFor="mine" className="text-sm font-normal">Only my groups</Label>
        </div>
      )}
    </div>
  )
}
