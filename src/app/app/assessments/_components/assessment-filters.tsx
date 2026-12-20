"use client"

import { useRouter } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { SUBJECTS, SUBJECT_LABEL } from "@/lib/constants"

const ANY = "__any"

export function AssessmentFilters({ learners, current, types }: { learners: { id: string; name: string }[]; current: Record<string, string | undefined>; types: { value: string; label: string }[] }) {
  const router = useRouter()
  const go = (k: string, v: string) => {
    const p = new URLSearchParams(Object.entries(current).filter(([, x]) => x) as [string, string][])
    if (v === ANY) p.delete(k)
    else p.set(k, v)
    router.push(`/app/assessments?${p.toString()}`)
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Select value={current.learner ?? ANY} onValueChange={(v) => go("learner", v)}>
        <SelectTrigger size="sm" className="min-w-44" aria-label="Learner"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>All learners</SelectItem>
          {learners.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={current.subject ?? ANY} onValueChange={(v) => go("subject", v)}>
        <SelectTrigger size="sm" className="min-w-36" aria-label="Subject"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>All subjects</SelectItem>
          {SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={current.type ?? ANY} onValueChange={(v) => go("type", v)}>
        <SelectTrigger size="sm" className="min-w-40" aria-label="Type"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>All types</SelectItem>
          {types.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {(current.learner || current.subject || current.type) && (
        <Button variant="ghost" size="sm" onClick={() => router.push("/app/assessments")}>Clear</Button>
      )}
    </div>
  )
}
