"use client"

import { useState } from "react"
import { EyeIcon, PauseIcon, PlayIcon, SendIcon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel, FieldDescription } from "@/components/ui/field"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { approveSendAction, holdReportAction, releaseHoldAction, saveReportAction } from "../actions"

type Values = { id: string; summary: string; strengths: string; target: string; homeActivity: string; status: string }

/** What the parent will see — keep in sync with the portal's report view. */
export function ParentReportPreview({ v, childName, yearLabel, period }: { v: Omit<Values, "id" | "status">; childName: string; yearLabel: string; period: string }) {
  return (
    <article className="space-y-4 rounded-xl border bg-background p-5">
      <header>
        <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">Weekly update · {period}</p>
        <h3 className="font-display text-xl font-semibold">{childName}, {yearLabel}</h3>
      </header>
      <p className="text-sm leading-relaxed whitespace-pre-line">{v.summary}</p>
      {v.strengths && (
        <section><h4 className="text-sm font-semibold">Strengths</h4><p className="text-sm whitespace-pre-line">{v.strengths}</p></section>
      )}
      {v.target && (
        <section><h4 className="text-sm font-semibold">Next step</h4><p className="text-sm whitespace-pre-line">{v.target}</p></section>
      )}
      {v.homeActivity && (
        <section className="rounded-lg bg-secondary p-3"><h4 className="text-sm font-semibold">Try at home</h4><p className="text-sm whitespace-pre-line">{v.homeActivity}</p></section>
      )}
      <p className="text-xs text-muted-foreground">Tutor approved. This describes progress in tuition and is not a school grade.</p>
    </article>
  )
}

export function ReportEditor({
  report, childName, yearLabel, period, editable, blocked, recipients,
}: {
  report: Values
  childName: string
  yearLabel: string
  period: string
  editable: boolean
  blocked: boolean
  recipients: { name: string; email: string; relationship: string }[]
}) {
  const [v, setV] = useState(report)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [holdOpen, setHoldOpen] = useState(false)
  const hidden = (
    <>
      <input type="hidden" name="id" value={v.id} />
      <input type="hidden" name="summary" value={v.summary} />
      <input type="hidden" name="strengths" value={v.strengths} />
      <input type="hidden" name="target" value={v.target} />
      <input type="hidden" name="homeActivity" value={v.homeActivity} />
    </>
  )
  const field = (k: "summary" | "strengths" | "target" | "homeActivity", label: string, rows: number, hint?: string) => (
    <Field>
      <FieldLabel htmlFor={k}>{label}</FieldLabel>
      <Textarea id={k} rows={rows} value={v[k]} readOnly={!editable} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </Field>
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>{editable ? "Edit and approve" : "Sent report"}</CardTitle>
        <CardDescription>Plain UK English. State only what was observed. Do not mention other children, incidents or medical details.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {field("summary", "Summary", 6)}
        {field("strengths", "Strengths", 2)}
        {field("target", "Next step", 2, "One clear improvement target.")}
        {field("homeActivity", "Try at home", 2, "A practical five-minute activity.")}
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <Dialog>
          <DialogTrigger asChild><Button variant="outline" size="sm"><EyeIcon /> Preview as parent</Button></DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Parent view</DialogTitle>
              <DialogDescription>Exactly what authorised guardians will see in their portal.</DialogDescription>
            </DialogHeader>
            <ParentReportPreview v={v} childName={childName} yearLabel={yearLabel} period={period} />
          </DialogContent>
        </Dialog>
        {editable && (
          <>
            <ActionForm action={saveReportAction}>
              {hidden}
              <SubmitButton variant="outline" size="sm" pendingText="Saving…">Save draft</SubmitButton>
            </ActionForm>
            {report.status === "HELD" ? (
              <ActionForm action={releaseHoldAction}>
                <input type="hidden" name="id" value={v.id} />
                <SubmitButton variant="outline" size="sm"><PlayIcon /> Release hold</SubmitButton>
              </ActionForm>
            ) : (
              <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
                <DialogTrigger asChild><Button variant="ghost" size="sm"><PauseIcon /> Hold</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Hold this report</DialogTitle>
                    <DialogDescription>Held reports are excluded from sending until released. The reason is kept on record.</DialogDescription>
                  </DialogHeader>
                  <ActionForm action={holdReportAction} onSuccess={() => setHoldOpen(false)} className="space-y-3">
                    <input type="hidden" name="id" value={v.id} />
                    <Input name="reason" placeholder="e.g. Awaiting conversation with parent" required aria-label="Reason" />
                    <div className="flex justify-end"><SubmitButton>Hold report</SubmitButton></div>
                  </ActionForm>
                </DialogContent>
              </Dialog>
            )}
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogTrigger asChild>
                <Button size="sm" className="ml-auto" disabled={blocked || report.status === "HELD" || !recipients.length || !v.summary.trim()}>
                  <SendIcon /> Approve &amp; send
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Send {childName}&apos;s weekly update?</AlertDialogTitle>
                  <AlertDialogDescription>
                    It will be published to the parent portal and an email notification (with no personal details in the subject) sent to:
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <ActionForm action={approveSendAction} onSuccess={() => setConfirmOpen(false)} className="space-y-4">
                  {hidden}
                  <ul className="space-y-1 rounded-lg border p-3 text-sm">
                    {recipients.map((r) => <li key={r.email}>{r.name} <span className="text-muted-foreground">({r.relationship.toLowerCase()}) · {r.email}</span></li>)}
                  </ul>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox name="confirmRecipients" required />
                    I have checked the content and these recipients are correct.
                  </label>
                  <AlertDialogFooter>
                    <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
                    <SubmitButton pendingText="Sending…">Approve and send</SubmitButton>
                  </AlertDialogFooter>
                </ActionForm>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </CardFooter>
    </Card>
  )
}
