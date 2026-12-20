"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CheckIcon, ChevronsUpDownIcon, ClockIcon, ExternalLinkIcon, LayoutTemplateIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { YEAR_SHORT } from "@/lib/constants"
import type { WsObjective, WsSection } from "../_lib/types"
import { applyTemplateAction, saveObjectivesAction, savePlanAction } from "../actions"
import { SaveIndicator, useAutosave } from "./use-autosave"

export type WsResource = { id: string; title: string; type: string; durationMins: number | null; level: string | null; pageRange: string | null; licence: string | null; codes: string[] }

export function PlanPanel({
  occurrenceId, objectives, selectedCodes, plan, templates, resources,
}: {
  occurrenceId: string
  objectives: WsObjective[]
  selectedCodes: string[]
  plan: WsSection[]
  templates: { id: string; title: string; durationMins: number }[]
  resources: WsResource[]
}) {
  const router = useRouter()
  const [codes, setCodes] = React.useState(selectedCodes)
  const [open, setOpen] = React.useState(false)
  const [sections, setSections] = React.useState<WsSection[]>(plan)
  const [seen, setSeen] = React.useState({ plan, selectedCodes })
  if (seen.plan !== plan || seen.selectedCodes !== selectedCodes) {
    setSeen({ plan, selectedCodes })
    if (seen.plan !== plan) setSections(plan)
    if (seen.selectedCodes !== selectedCodes) setCodes(selectedCodes)
  }

  const saveCodes = async (next: string[]) => {
    setCodes(next)
    const r = await saveObjectivesAction(occurrenceId, next)
    if (!r.ok) toast.error(r.error)
    else router.refresh()
  }
  const toggle = (code: string) => void saveCodes(codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code])

  const { state, savedAt } = useAutosave(sections, async (s) => (await savePlanAction(occurrenceId, s)).ok, { delay: 1000 })
  const total = sections.reduce((a, s) => a + (s.minutes || 0), 0)
  const selectedObjs = objectives.filter((o) => codes.includes(o.code))

  return (
    <div className="space-y-5">
      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base">Learning objectives</CardTitle>
          <CardDescription>Shared objectives for this lesson; each child&apos;s evidence is recorded separately.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {selectedObjs.length === 0 && <span className="text-sm text-muted-foreground">No objectives chosen yet.</span>}
            {selectedObjs.map((o) => (
              <Badge key={o.code} variant="secondary" className="gap-1 py-1 pr-1 text-xs font-normal">
                <span className="font-mono">{o.code}</span> {o.description}
                <button type="button" onClick={() => toggle(o.code)} className="ml-1 rounded p-0.5 hover:bg-background/70" aria-label={`Remove ${o.code}`}><XIcon className="size-3" /></button>
              </Badge>
            ))}
          </div>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between sm:w-80">
                Choose objectives… <ChevronsUpDownIcon className="opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[min(32rem,90vw)] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search by code, strand or skill…" />
                <CommandList>
                  <CommandEmpty>No objectives found.</CommandEmpty>
                  <CommandGroup>
                    {objectives.map((o) => (
                      <CommandItem key={o.code} value={`${o.code} ${o.strand} ${o.description}`} onSelect={() => toggle(o.code)}>
                        <CheckIcon className={cn("size-4", codes.includes(o.code) ? "opacity-100" : "opacity-0")} />
                        <span className="font-mono text-xs text-muted-foreground">{o.code}</span>
                        <span className="truncate">{o.description}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{YEAR_SHORT[o.yearGroup]}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </CardContent>
      </Card>

      <Card className="gap-3">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">Lesson plan</CardTitle>
            <CardDescription className="flex items-center gap-2"><ClockIcon className="size-3.5" /> {total} minutes planned · <SaveIndicator state={state} savedAt={savedAt} /></CardDescription>
          </div>
          {templates.length > 0 && (
            <Select
              value=""
              onValueChange={async (id) => {
                if (sections.length && !window.confirm("Replace the current plan with this template?")) return
                const r = await applyTemplateAction(occurrenceId, id)
                if (r.ok) { toast.success(r.message ?? "Template applied"); router.refresh() } else toast.error(r.error)
              }}
            >
              <SelectTrigger size="sm" className="w-60" aria-label="Apply a lesson template"><LayoutTemplateIcon className="size-4" /><SelectValue placeholder="Apply a template…" /></SelectTrigger>
              <SelectContent>{templates.map((t) => <SelectItem key={t.id} value={t.id}>{t.title} ({t.durationMins} min)</SelectItem>)}</SelectContent>
            </Select>
          )}
        </CardHeader>
        <CardContent>
          {sections.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Apply a template to build the lesson structure.</p>
          ) : (
            <ol className="space-y-3">
              {sections.map((s, i) => (
                <li key={s.key + i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[150px_1fr]">
                  <div>
                    <div className="text-sm font-medium">{s.title}</div>
                    <div className="text-xs tabular-nums text-muted-foreground">{s.minutes} min</div>
                  </div>
                  <Textarea
                    rows={2}
                    aria-label={`Notes for ${s.title}`}
                    value={s.notes ?? ""}
                    onChange={(e) => setSections((all) => all.map((x, j) => (j === i ? { ...x, notes: e.target.value } : x)))}
                    className="min-h-14"
                  />
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card className="gap-3">
        <CardHeader>
          <CardTitle className="text-base">Approved resources</CardTitle>
          <CardDescription>Published or approved resources mapped to the chosen objectives. Licensed items stay in-session.</CardDescription>
        </CardHeader>
        <CardContent>
          {resources.length === 0 ? (
            <p className="text-sm text-muted-foreground">{codes.length ? "No approved resources are mapped to these objectives — a content gap to flag in the library." : "Choose objectives to see matching resources."}</p>
          ) : (
            <ul className="divide-y">
              {resources.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <div className="min-w-0">
                    <Link href={`/app/resources/${r.id}`} className="font-medium hover:underline">{r.title}</Link>
                    <div className="text-xs text-muted-foreground">
                      {r.type.toLowerCase().replace(/_/g, " ")}{r.durationMins ? ` · ${r.durationMins} min` : ""}{r.level ? ` · ${r.level.toLowerCase()}` : ""}{r.pageRange ? ` · pp. ${r.pageRange}` : ""} · {r.codes.join(", ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.licence === "LICENSED" && <Badge variant="outline">Licensed</Badge>}
                    <Button asChild size="sm" variant="ghost"><Link href={`/app/resources/${r.id}`}><ExternalLinkIcon /> Open</Link></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
