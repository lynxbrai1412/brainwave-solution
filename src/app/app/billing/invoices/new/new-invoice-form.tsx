"use client"

import * as React from "react"
import { PlusIcon, Trash2Icon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { formatGBP } from "@/lib/format"
import { createManualInvoiceAction } from "../../actions"

type Line = { description: string; quantity: string; unit: string; discount: string }
const blank = (): Line => ({ description: "", quantity: "1", unit: "", discount: "" })
const toPence = (s: string) => {
  const n = parseFloat(s.replace(/[£,\s]/g, ""))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

export function NewInvoiceForm({
  guardians, presets,
}: {
  guardians: { id: string; label: string }[]
  presets: { label: string; unitPence: number }[]
}) {
  const [lines, setLines] = React.useState<Line[]>([blank()])
  const update = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const total = lines.reduce((s, l) => s + Math.round(toPence(l.unit) * (parseFloat(l.quantity) || 0)) - toPence(l.discount), 0)

  return (
    <ActionForm action={createManualInvoiceAction} className="space-y-6" refresh={false}>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <Card>
        <CardHeader><CardTitle className="text-base">Bill to</CardTitle></CardHeader>
        <CardContent>
          <Field className="max-w-md">
            <FieldLabel htmlFor="guardianId">Guardian (payer)</FieldLabel>
            <Select name="guardianId" required>
              <SelectTrigger id="guardianId"><SelectValue placeholder="Choose a family" /></SelectTrigger>
              <SelectContent>
                {guardians.map((g) => <SelectItem key={g.id} value={g.id}>{g.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Lines</CardTitle>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <Button key={p.label} type="button" size="sm" variant="outline" onClick={() => setLines((ls) => [...ls.filter((l) => l.description || l.unit), { description: p.label, quantity: "1", unit: (p.unitPence / 100).toFixed(2), discount: "" }])}>
                + {p.label} ({formatGBP(p.unitPence)})
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_90px_110px_110px_auto] sm:items-end">
              <Field><FieldLabel htmlFor={`d${i}`}>Description</FieldLabel><Input id={`d${i}`} value={l.description} onChange={(e) => update(i, { description: e.target.value })} placeholder="e.g. Make-up session — Ava" /></Field>
              <Field><FieldLabel htmlFor={`q${i}`}>Qty / hours</FieldLabel><Input id={`q${i}`} inputMode="decimal" value={l.quantity} onChange={(e) => update(i, { quantity: e.target.value })} /></Field>
              <Field><FieldLabel htmlFor={`u${i}`}>Unit (£)</FieldLabel><Input id={`u${i}`} inputMode="decimal" value={l.unit} onChange={(e) => update(i, { unit: e.target.value })} /></Field>
              <Field><FieldLabel htmlFor={`x${i}`}>Discount (£)</FieldLabel><Input id={`x${i}`} inputMode="decimal" value={l.discount} onChange={(e) => update(i, { discount: e.target.value })} /></Field>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2Icon /></Button>
            </div>
          ))}
          <div className="flex items-center justify-between">
            <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, blank()])}><PlusIcon /> Add line</Button>
            <p className="text-sm">Total <span className="ml-2 text-lg font-semibold tabular-nums">{formatGBP(Math.max(0, total))}</span></p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-4">
          <Field><FieldLabel htmlFor="notes">Notes (optional, shown on invoice)</FieldLabel><Textarea id="notes" name="notes" rows={2} /></Field>
          <Field orientation="horizontal">
            <Checkbox id="issue" name="issue" defaultChecked />
            <FieldLabel htmlFor="issue" className="font-normal">Issue immediately (otherwise save as draft)</FieldLabel>
          </Field>
          <SubmitButton pendingText="Creating…">Create invoice</SubmitButton>
        </CardContent>
      </Card>
    </ActionForm>
  )
}
