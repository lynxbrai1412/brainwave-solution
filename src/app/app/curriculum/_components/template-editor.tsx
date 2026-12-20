"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { SUBJECTS, SUBJECT_LABEL, YEAR_GROUPS, YEAR_SHORT } from "@/lib/constants"
import { cn } from "@/lib/utils"
import { saveTemplateAction } from "../actions"

export type EditorTemplate = {
  id?: string
  title: string
  subject: string
  yearGroups: string[]
  durationMins: number
  objectiveCodes: string[]
  sections: { key: string; title: string; minutes: number; notes: string }[]
  status: string
}

export function TemplateEditor({ initial, objectives }: { initial: EditorTemplate; objectives: { code: string; description: string }[] }) {
  const [t, setT] = useState<EditorTemplate>(initial)
  const [objInput, setObjInput] = useState("")
  const [pending, start] = useTransition()
  const router = useRouter()
  const total = t.sections.reduce((s, x) => s + (Number(x.minutes) || 0), 0)

  const update = (i: number, patch: Partial<EditorTemplate["sections"][number]>) =>
    setT((p) => ({ ...p, sections: p.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
  const move = (i: number, dir: -1 | 1) =>
    setT((p) => {
      const arr = [...p.sections]
      const j = i + dir
      if (j < 0 || j >= arr.length) return p
      ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
      return { ...p, sections: arr }
    })
  const addObjective = () => {
    const code = objInput.trim().toUpperCase()
    if (!code) return
    if (!objectives.some((o) => o.code === code)) {
      toast.error(`${code} is not in the curriculum catalogue`)
      return
    }
    if (!t.objectiveCodes.includes(code)) setT((p) => ({ ...p, objectiveCodes: [...p.objectiveCodes, code] }))
    setObjInput("")
  }

  const save = () =>
    start(async () => {
      const res = await saveTemplateAction({ ...t, status: t.status as "DRAFT" })
      if (res.ok) {
        toast.success(res.message ?? "Saved")
        const id = (res.data as { id: string } | undefined)?.id
        if (!t.id && id) router.replace(`/app/curriculum/templates/${id}`)
        else router.refresh()
      } else toast.error(res.error)
    })

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader>
          <CardTitle>Sections</CardTitle>
          <CardDescription>
            Total <span className={cn("font-medium tabular-nums", total !== t.durationMins && "text-warning-foreground dark:text-warning")}>{total} min</span> of {t.durationMins} min lesson
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {t.sections.map((s, i) => (
            <div key={s.key} className="grid gap-2 rounded-lg border bg-card p-3 sm:grid-cols-[auto_1fr_90px_auto]">
              <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
              <div className="space-y-2">
                <Input aria-label={`Section ${i + 1} title`} value={s.title} onChange={(e) => update(i, { title: e.target.value })} placeholder="Section title" />
                <Textarea aria-label={`Section ${i + 1} notes`} value={s.notes} onChange={(e) => update(i, { notes: e.target.value })} rows={2} placeholder="Teaching notes, resources, differentiation…" />
              </div>
              <div>
                <Input aria-label={`Section ${i + 1} minutes`} type="number" min={0} max={120} value={s.minutes} onChange={(e) => update(i, { minutes: Number(e.target.value) })} />
                <span className="text-xs text-muted-foreground">minutes</span>
              </div>
              <div className="flex gap-1 sm:flex-col">
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUpIcon /></Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === t.sections.length - 1} onClick={() => move(i, 1)}><ArrowDownIcon /></Button>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove section" onClick={() => setT((p) => ({ ...p, sections: p.sections.filter((_, j) => j !== i) }))}><Trash2Icon /></Button>
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setT((p) => ({ ...p, sections: [...p.sections, { key: `s${Date.now()}`, title: "", minutes: 5, notes: "" }] }))}
          >
            <PlusIcon /> Add section
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Template details</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field>
              <FieldLabel htmlFor="title">Title</FieldLabel>
              <Input id="title" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} placeholder="Standard 60-minute lesson" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Subject</FieldLabel>
                <Select value={t.subject} onValueChange={(v) => setT({ ...t, subject: v })}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{SUBJECTS.map((s) => <SelectItem key={s} value={s}>{SUBJECT_LABEL[s]}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="duration">Duration</FieldLabel>
                <Input id="duration" type="number" min={15} max={120} step={5} value={t.durationMins} onChange={(e) => setT({ ...t, durationMins: Number(e.target.value) })} />
              </Field>
            </div>
            <Field>
              <FieldLabel>Year groups</FieldLabel>
              <div className="flex flex-wrap gap-3">
                {YEAR_GROUPS.map((y) => (
                  <label key={y} className="flex items-center gap-1.5 text-sm">
                    <Checkbox
                      checked={t.yearGroups.includes(y)}
                      onCheckedChange={(c) => setT({ ...t, yearGroups: c ? [...t.yearGroups, y] : t.yearGroups.filter((x) => x !== y) })}
                    />
                    {YEAR_SHORT[y]}
                  </label>
                ))}
              </div>
            </Field>
            <Field>
              <FieldLabel>Status</FieldLabel>
              <Select value={t.status} onValueChange={(v) => setT({ ...t, status: v })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["DRAFT", "REVIEW", "APPROVED", "PUBLISHED", "RETIRED"].map((s) => (
                    <SelectItem key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="obj">Objectives</FieldLabel>
              <div className="flex gap-2">
                <Input id="obj" list="objective-codes" value={objInput} onChange={(e) => setObjInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addObjective() } }} placeholder="M-Y3-FR-02" className="font-mono" />
                <Button type="button" variant="outline" onClick={addObjective}>Add</Button>
              </div>
              <datalist id="objective-codes">{objectives.map((o) => <option key={o.code} value={o.code}>{o.description}</option>)}</datalist>
              <FieldDescription>Optional default objectives for this template.</FieldDescription>
              <div className="flex flex-wrap gap-1.5">
                {t.objectiveCodes.map((c) => (
                  <Badge key={c} variant="secondary" className="gap-1 font-mono">
                    {c}
                    <button type="button" aria-label={`Remove ${c}`} className="ml-0.5 opacity-60 hover:opacity-100" onClick={() => setT({ ...t, objectiveCodes: t.objectiveCodes.filter((x) => x !== c) })}>×</button>
                  </Badge>
                ))}
              </div>
            </Field>
          </CardContent>
        </Card>
        <Button className="w-full" size="lg" onClick={save} disabled={pending}>
          {pending && <Spinner />} Save template
        </Button>
      </div>
    </div>
  )
}
