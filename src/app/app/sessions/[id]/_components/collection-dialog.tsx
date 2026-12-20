"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { DoorOpenIcon, PhoneCallIcon, ShieldAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import type { WsLearner } from "../_lib/types"
import { escalateCollectionAction, recordCollectionAction } from "../actions"

export function CollectionDialog({ occurrenceId, learner }: { occurrenceId: string; learner: WsLearner }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [mode, setMode] = React.useState<"verify" | "escalate">("verify")
  const [choice, setChoice] = React.useState("")
  const [checked, setChecked] = React.useState(false)
  const [pending, start] = React.useTransition()
  const first = learner.name.split(" ")[0]
  const chosen = learner.collectors.find((c) => c.value === choice)

  const release = () => start(async () => {
    const r = await recordCollectionAction({ occurrenceId, bookingId: learner.bookingId, collector: choice })
    if (!r.ok) return void toast.error(r.error)
    toast.success(r.message ?? "Collection recorded")
    setOpen(false)
    router.refresh()
  })

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setMode("verify"); setChoice(""); setChecked(false) } }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8"><DoorOpenIcon /> Collection</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        {mode === "verify" ? (
          <>
            <DialogHeader>
              <DialogTitle>Who is collecting {first}?</DialogTitle>
              <DialogDescription>Verify identity in person using the written procedure. Only adults on this list may collect.</DialogDescription>
            </DialogHeader>
            {learner.collectors.length === 0 ? (
              <Alert variant="destructive"><AlertDescription>No authorised collectors are recorded. Do not release — contact the guardian.</AlertDescription></Alert>
            ) : (
              <RadioGroup value={choice} onValueChange={setChoice} className="gap-2">
                {learner.collectors.map((c) => (
                  <Label key={c.value} htmlFor={c.value} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                    <RadioGroupItem id={c.value} value={c.value} className="mt-0.5" />
                    <span className="space-y-0.5">
                      <span className="block font-medium">{c.label}</span>
                      {c.hint && <span className="block text-xs text-muted-foreground">Collection password: <strong className="font-mono">{c.hint}</strong></span>}
                      {c.restrictions && <span className="block text-xs text-destructive">Restriction: {c.restrictions}</span>}
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            )}
            {chosen && (
              <label className="flex items-start gap-2 rounded-md bg-muted/50 p-2 text-sm">
                <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                I have verified this adult&apos;s identity{chosen.hint ? " and collection password" : ""} in person.
              </label>
            )}
            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setMode("escalate")}>
                <ShieldAlertIcon /> Someone else / not on list
              </Button>
              <Button onClick={release} disabled={!choice || !checked || pending}>{pending && <Spinner />} Record collection</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive"><ShieldAlertIcon className="size-5" /> Do not release {first}</DialogTitle>
              <DialogDescription>The app never authorises a release. Follow the written collection procedure.</DialogDescription>
            </DialogHeader>
            <Alert>
              <PhoneCallIcon />
              <AlertTitle>Manual escalation procedure</AlertTitle>
              <AlertDescription>
                <ol className="mt-1 list-decimal space-y-1 pl-4">
                  <li>Keep {first} supervised inside with you.</li>
                  <li>Politely explain you can only release to authorised adults.</li>
                  <li>Call the authorised guardian on their verified number to confirm.</li>
                  <li>If a guardian gives permission, they must add the adult as an authorised collector before release.</li>
                  <li>If a child is in immediate danger, call <strong>999</strong>. For concerns, contact Medway children&apos;s services per policy.</li>
                </ol>
              </AlertDescription>
            </Alert>
            <ActionForm action={escalateCollectionAction} onSuccess={() => setOpen(false)} className="space-y-3">
              <input type="hidden" name="occurrenceId" value={occurrenceId} />
              <input type="hidden" name="bookingId" value={learner.bookingId} />
              <div className="space-y-1.5"><Label htmlFor="who">Adult presenting (name / description)</Label><Input id="who" name="who" placeholder="e.g. Man who said he was 'Uncle Joe'" /></div>
              <div className="space-y-1.5"><Label htmlFor="desc">Factual observations</Label><Textarea id="desc" name="description" required minLength={10} placeholder="Time, what was said, how identity was checked…" /></div>
              <div className="space-y-1.5"><Label htmlFor="acts">Actions taken</Label><Textarea id="acts" name="actions" placeholder="e.g. Called Jane Clarke at 17:05; she is on her way." /></div>
              <DialogFooter className="gap-2 sm:justify-between">
                <Button type="button" variant="outline" onClick={() => setMode("verify")}>Back</Button>
                <SubmitButton variant="destructive" pendingText="Recording…">Record restricted incident</SubmitButton>
              </DialogFooter>
            </ActionForm>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
