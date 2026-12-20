"use client"

import * as React from "react"
import { toast } from "sonner"
import { HistoryIcon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { MASTERY_DESCRIPTION, MASTERY_LABEL, MASTERY_ORDER, YEAR_SHORT } from "@/lib/constants"
import type { MasteryLevel } from "@/generated/prisma/enums"
import type { WsEvidence, WsLearner, WsObjective } from "../_lib/types"
import { removeEvidenceAction, saveEvidenceAction, type EvidenceInput } from "../actions"
import { SaveIndicator, useAutosave } from "./use-autosave"

type Draft = Omit<EvidenceInput, "occurrenceId" | "learnerId">
type CardModel = { key: string; draft: Draft; updatedAt: string | null; restored?: boolean }

const storageKey = (occ: string, learner: string, key: string) => `ss-ev:${occ}:${learner}:${key}`

function toDraft(e: WsEvidence): Draft {
  return {
    evidenceId: e.id, objectiveId: e.objectiveId, level: e.level, independence: e.independence as Draft["independence"],
    confidence: e.confidence, scoreNum: e.scoreNum, scoreDen: e.scoreDen, workbookPages: e.workbookPages, observation: e.observation,
    misconceptions: e.misconceptions, homework: e.homework, nextAction: e.nextAction,
  }
}

function emptyDraft(objectiveId: string | null): Draft {
  return { evidenceId: null, objectiveId, level: "NOT_ASSESSED", independence: null, confidence: null, scoreNum: null, scoreDen: null, workbookPages: null, observation: null, misconceptions: null, homework: null, nextAction: null }
}

export function EvidencePanel({
  occurrenceId, delivered, learners, objectives, selectedCodes, activeLearnerId, onSelect,
}: {
  occurrenceId: string
  delivered: boolean
  learners: WsLearner[]
  objectives: WsObjective[]
  selectedCodes: string[]
  activeLearnerId: string
  onSelect: (id: string) => void
}) {
  const learner = learners.find((l) => l.learnerId === activeLearnerId) ?? learners[0]
  if (!learner) return <p className="py-10 text-center text-sm text-muted-foreground">No learners booked yet.</p>
  return (
    <div className="space-y-4">
      <ToggleGroup type="single" variant="outline" value={learner.learnerId} onValueChange={(v) => v && onSelect(v)} className="w-full flex-wrap justify-start" aria-label="Choose learner">
        {learners.map((l) => (
          <ToggleGroupItem key={l.learnerId} value={l.learnerId} className="h-10 flex-1 px-4 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
            {l.name.split(" ")[0]} <span className="text-xs opacity-70">{YEAR_SHORT[l.yearGroup]}</span>
            {l.evidence.length > 0 && <span className="ml-1 rounded-full bg-background/30 px-1.5 text-[0.65rem]">{l.evidence.length}</span>}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {delivered && (
        <Alert>
          <HistoryIcon />
          <AlertDescription>This session is complete. Edits are saved as corrections (the original is kept) and send the week&apos;s report back for review.</AlertDescription>
        </Alert>
      )}
      <LearnerEvidence key={learner.learnerId} occurrenceId={occurrenceId} delivered={delivered} learner={learner} objectives={objectives} selectedCodes={selectedCodes} />
    </div>
  )
}

function LearnerEvidence({ occurrenceId, delivered, learner, objectives, selectedCodes }: { occurrenceId: string; delivered: boolean; learner: WsLearner; objectives: WsObjective[]; selectedCodes: string[] }) {
  const [cards, setCards] = React.useState<CardModel[]>(() => learner.evidence.map((e) => ({ key: e.id, draft: toDraft(e), updatedAt: e.updatedAt })))

  // Restore unsaved drafts from this device (interrupted session, LES-03).
  React.useEffect(() => {
    const prefix = storageKey(occurrenceId, learner.learnerId, "")
    const stored = new Map<string, { draft: Draft; at: string }>()
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (!k || !k.startsWith(prefix)) continue
      try { stored.set(k.slice(prefix.length), JSON.parse(localStorage.getItem(k)!)) } catch {}
    }
    if (!stored.size) return
    // Syncing from an external store (localStorage) that is unavailable during SSR.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCards((current) => {
      const next = current.map((c) => {
        const saved = stored.get(c.key)
        if (saved && (!c.updatedAt || new Date(saved.at) > new Date(c.updatedAt))) return { ...c, draft: saved.draft, restored: true }
        return c
      })
      for (const [key, saved] of stored) {
        if (key.startsWith("new-") && !next.some((c) => c.key === key)) next.push({ key, draft: saved.draft, updatedAt: null, restored: true })
      }
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const used = new Set(cards.map((c) => c.draft.objectiveId ?? "general"))
  const suggested = objectives.filter((o) => selectedCodes.includes(o.code) && !used.has(o.id))
  const [adding, setAdding] = React.useState("")

  const add = (objectiveId: string | null) => {
    const key = `new-${crypto.randomUUID().slice(0, 8)}`
    setCards((c) => [...c, { key, draft: emptyDraft(objectiveId), updatedAt: null }])
    setAdding("")
  }

  return (
    <div className="space-y-4">
      {cards.length === 0 && (
        <Card className="border-dashed bg-muted/30">
          <CardContent className="py-6 text-center text-sm text-muted-foreground">
            No evidence for {learner.name.split(" ")[0]} yet. Absence of evidence is recorded as <em>Not assessed</em> — never zero.
          </CardContent>
        </Card>
      )}
      {cards.map((c) => (
        <EvidenceCard
          key={c.key}
          model={c}
          occurrenceId={occurrenceId}
          learnerId={learner.learnerId}
          learnerName={learner.name.split(" ")[0]!}
          delivered={delivered}
          objectives={objectives}
          onRemoved={() => setCards((cs) => cs.filter((x) => x.key !== c.key))}
        />
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {suggested.map((o) => (
          <Button key={o.id} size="sm" variant="outline" onClick={() => add(o.id)}><PlusIcon /> {o.code}</Button>
        ))}
        <Select value={adding} onValueChange={(v) => add(v === "general" ? null : v)}>
          <SelectTrigger size="sm" className="w-56" aria-label="Add evidence for another objective"><SelectValue placeholder="Add evidence for…" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="general">General observation (no objective)</SelectItem>
            <ObjectiveOptions objectives={objectives} />
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

function ObjectiveOptions({ objectives }: { objectives: WsObjective[] }) {
  const byYear = new Map<string, WsObjective[]>()
  for (const o of objectives) byYear.set(o.yearGroup, [...(byYear.get(o.yearGroup) ?? []), o])
  return (
    <>
      {[...byYear.entries()].map(([y, list]) => (
        <SelectGroup key={y}>
          <SelectLabel>{YEAR_SHORT[y as WsObjective["yearGroup"]]}</SelectLabel>
          {list.map((o) => <SelectItem key={o.id} value={o.id}>{o.code} — {o.description}</SelectItem>)}
        </SelectGroup>
      ))}
    </>
  )
}

function EvidenceCard({
  model, occurrenceId, learnerId, learnerName, delivered, objectives, onRemoved,
}: {
  model: CardModel
  occurrenceId: string
  learnerId: string
  learnerName: string
  delivered: boolean
  objectives: WsObjective[]
  onRemoved: () => void
}) {
  const [d, setD] = React.useState<Draft>(model.draft)
  const [errors, setErrors] = React.useState<Record<string, string[] | undefined>>({})
  const idRef = React.useRef<string | null>(model.draft.evidenceId)
  const sKey = storageKey(occurrenceId, learnerId, model.key)
  const objective = objectives.find((o) => o.id === d.objectiveId)

  const save = React.useCallback(async (draft: Draft) => {
    const r = await saveEvidenceAction({ ...draft, evidenceId: idRef.current, occurrenceId, learnerId })
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {})
      if (!r.fieldErrors) toast.error(r.error)
      return false
    }
    setErrors({})
    idRef.current = r.data!.id
    localStorage.removeItem(sKey)
    return true
  }, [occurrenceId, learnerId, sKey])

  const { state, savedAt, flush } = useAutosave(d, save, { enabled: !delivered })

  const update = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((prev) => {
      const next = { ...prev, [k]: v }
      try { localStorage.setItem(sKey, JSON.stringify({ draft: next, at: new Date().toISOString() })) } catch {}
      return next
    })
  }
  const num = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.floor(Number(s))))

  const remove = async () => {
    localStorage.removeItem(sKey)
    if (idRef.current) {
      const r = await removeEvidenceAction(occurrenceId, idRef.current)
      if (!r.ok) return void toast.error(r.error)
    }
    onRemoved()
  }

  const fieldId = (f: string) => `${model.key}-${f}`

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-sm">
            {objective ? <><span className="font-mono text-xs text-muted-foreground">{objective.code}</span> {objective.description}</> : "General observation"}
          </CardTitle>
          {objective?.rubric && <p className="text-xs text-muted-foreground">Rubric: {objective.rubric}</p>}
          {model.restored && <p className="text-xs font-medium text-info">Restored unsaved changes from this device</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <SaveIndicator state={state} savedAt={savedAt} />
          {delivered ? (
            <Button size="sm" onClick={() => void flush().then((ok) => ok && toast.success("Correction saved; report flagged for review"))} disabled={state === "saving" || state === "idle" || state === "saved"}>
              {state === "saving" ? <Spinner /> : <SaveIcon />} Save correction
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button size="icon" variant="ghost" className="size-8" aria-label="Remove this evidence entry" onClick={remove}><Trash2Icon /></Button>
              </TooltipTrigger>
              <TooltipContent>Remove entry</TooltipContent>
            </Tooltip>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label>Attainment for {learnerName}</Label>
          <ToggleGroup type="single" variant="outline" value={d.level} onValueChange={(v) => v && update("level", v as MasteryLevel)} className="grid w-full grid-cols-5" aria-label="Mastery level">
            {MASTERY_ORDER.map((m) => (
              <Tooltip key={m}>
                <TooltipTrigger asChild>
                  <ToggleGroupItem value={m} className={cn("h-10 px-1 text-[0.72rem] sm:text-xs", "data-[state=on]:bg-primary data-[state=on]:text-primary-foreground")}>{MASTERY_LABEL[m]}</ToggleGroupItem>
                </TooltipTrigger>
                <TooltipContent>{MASTERY_DESCRIPTION[m]}</TooltipContent>
              </Tooltip>
            ))}
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{MASTERY_DESCRIPTION[d.level]}</p>
        </div>
        <div className="grid gap-4 2xl:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Independence</Label>
            <ToggleGroup type="single" variant="outline" size="sm" value={d.independence ?? ""} onValueChange={(v) => update("independence", (v || null) as Draft["independence"])} className="w-full">
              <ToggleGroupItem value="INDEPENDENT" className="h-10 flex-1 px-2 text-xs">Independent</ToggleGroupItem>
              <ToggleGroupItem value="PROMPTED" className="h-10 flex-1 px-2 text-xs">Prompted</ToggleGroupItem>
              <ToggleGroupItem value="SUPPORTED" className="h-10 flex-1 px-2 text-xs">Supported</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="space-y-1.5">
            <Label>Confidence (1–5)</Label>
            <ToggleGroup type="single" variant="outline" size="sm" value={d.confidence ? String(d.confidence) : ""} onValueChange={(v) => update("confidence", v ? Number(v) : null)} className="w-full">
              {[1, 2, 3, 4, 5].map((n) => <ToggleGroupItem key={n} value={String(n)} className="flex-1" aria-label={`Confidence ${n}`}>{n}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_1.4fr]">
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("num")}>Marks</Label>
            <Input id={fieldId("num")} inputMode="numeric" value={d.scoreNum ?? ""} onChange={(e) => update("scoreNum", num(e.target.value))} aria-invalid={!!errors.scoreNum} placeholder="—" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("den")}>Out of</Label>
            <Input id={fieldId("den")} inputMode="numeric" value={d.scoreDen ?? ""} onChange={(e) => update("scoreDen", num(e.target.value))} aria-invalid={!!errors.scoreDen} placeholder="—" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={fieldId("pages")}>Workbook pages</Label>
            <Input id={fieldId("pages")} value={d.workbookPages ?? ""} onChange={(e) => update("workbookPages", e.target.value || null)} placeholder="e.g. pp. 14–15" />
          </div>
        </div>
        {(errors.scoreNum || errors.scoreDen) && <p className="text-sm text-destructive" role="alert">{(errors.scoreNum ?? errors.scoreDen)![0]}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          <Field id={fieldId("obs")} label="Observation" value={d.observation} onChange={(v) => update("observation", v)} placeholder="What you saw: method, explanation, prompts used…" />
          <Field id={fieldId("mis")} label="Misconceptions / errors" value={d.misconceptions} onChange={(v) => update("misconceptions", v)} placeholder="e.g. Thought a bigger denominator means a bigger fraction" />
          <Field id={fieldId("hw")} label="Homework" value={d.homework} onChange={(v) => update("homework", v)} placeholder="Short, practical home practice" />
          <Field id={fieldId("next")} label="Next action" value={d.nextAction} onChange={(v) => update("nextAction", v)} placeholder="Next teaching target" />
        </div>
      </CardContent>
    </Card>
  )
}

function Field({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string | null; onChange: (v: string | null) => void; placeholder?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={2} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} placeholder={placeholder} className="min-h-16" />
    </div>
  )
}
