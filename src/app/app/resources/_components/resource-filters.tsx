"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { FilterXIcon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_LABEL } from "@/lib/constants"
import { LEVELS, LICENCES, RESOURCE_STATUSES, RESOURCE_TYPES, RESOURCE_TYPE_LABEL } from "../_lib"

const ANY = "__any"
type Current = Record<string, string | undefined>

function cap(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ")
}

export function ResourceFilters({ current }: { current: Current }) {
  const router = useRouter()
  const [f, setF] = useState<Current>(current)
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v === ANY ? undefined : v }))
  const apply = (next: Current) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v)
    router.push(`/app/resources?${p.toString()}`)
  }
  const sel = (k: string, label: string, opts: { value: string; label: string }[]) => (
    <Select value={f[k] ?? ANY} onValueChange={(v) => set(k, v)}>
      <SelectTrigger size="sm" className="w-full sm:w-auto sm:min-w-32" aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>Any {label.toLowerCase()}</SelectItem>
        {opts.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
  return (
    <form
      className="space-y-3 rounded-xl border bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault()
        apply(f)
      }}
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search resources"
            value={f.q ?? ""}
            onChange={(e) => set("q", e.target.value)}
            placeholder='Try "Year 3 fractions developing 10 minutes"'
            className="pl-8"
          />
        </div>
        <Input aria-label="Objective code" value={f.objective ?? ""} onChange={(e) => set("objective", e.target.value)} placeholder="Objective code" className="font-mono sm:w-40" />
        <Button type="submit">Search</Button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {sel("subject", "Subject", SUBJECTS.map((s) => ({ value: s, label: SUBJECT_LABEL[s] })))}
        {sel("year", "Year", YEAR_GROUPS.map((y) => ({ value: y, label: YEAR_LABEL[y] })))}
        {sel("level", "Level", LEVELS.map((l) => ({ value: l, label: cap(l) })))}
        {sel("type", "Type", RESOURCE_TYPES.map((t) => ({ value: t, label: RESOURCE_TYPE_LABEL[t] })))}
        {sel("max", "Duration", [5, 10, 15, 20, 30].map((n) => ({ value: String(n), label: `Up to ${n} min` })))}
        {sel("licence", "Licence", LICENCES.map((l) => ({ value: l, label: cap(l) })))}
        {sel("status", "Status", [...RESOURCE_STATUSES.map((s) => ({ value: s, label: cap(s) })), { value: "all", label: "All incl. retired" }])}
        <Button type="button" variant="ghost" size="sm" onClick={() => { setF({ view: current.view }); apply({ view: current.view }) }}>
          <FilterXIcon /> Clear
        </Button>
        <Button type="submit" variant="secondary" size="sm">Apply</Button>
      </div>
    </form>
  )
}
