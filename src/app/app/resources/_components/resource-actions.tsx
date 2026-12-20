"use client"

import { useState } from "react"
import { Trash2Icon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { mapObjectiveAction, transitionResourceAction, unmapObjectiveAction } from "../actions"

const LABEL: Record<string, string> = {
  REVIEW: "Submit for review",
  APPROVED: "Approve",
  PUBLISHED: "Publish",
  RETIRED: "Retire",
  DRAFT: "Return to draft",
}

export function TransitionButtons({ id, next }: { id: string; next: string[] }) {
  const [confirm, setConfirm] = useState<string | null>(null)
  return (
    <div className="flex flex-wrap gap-2">
      {next.map((to) =>
        to === "RETIRED" ? (
          <AlertDialog key={to} open={confirm === to} onOpenChange={(o) => setConfirm(o ? to : null)}>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm">{LABEL[to]}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Retire this resource?</AlertDialogTitle>
                <AlertDialogDescription>
                  Retired resources can no longer be chosen for new lessons. Historic session references stay valid.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <ActionForm action={transitionResourceAction} onSuccess={() => setConfirm(null)}>
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="to" value={to} />
                  <SubmitButton variant="destructive">Retire</SubmitButton>
                </ActionForm>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          <ActionForm key={to} action={transitionResourceAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="to" value={to} />
            <SubmitButton size="sm" variant={to === "DRAFT" || to === "REVIEW" && next.length > 1 ? "outline" : "default"}>{LABEL[to]}</SubmitButton>
          </ActionForm>
        ),
      )}
    </div>
  )
}

export function MapObjectiveForm({ resourceId, codes }: { resourceId: string; codes: { code: string; description: string }[] }) {
  return (
    <ActionForm action={mapObjectiveAction} resetOnSuccess className="flex flex-col gap-2 sm:flex-row">
      <input type="hidden" name="resourceId" value={resourceId} />
      <Input name="code" list="all-objective-codes" placeholder="Objective code" aria-label="Objective code" className="font-mono" required />
      <datalist id="all-objective-codes">{codes.map((c) => <option key={c.code} value={c.code}>{c.description}</option>)}</datalist>
      <Input name="pages" placeholder="Pages (optional)" aria-label="Pages" className="sm:w-36" />
      <SubmitButton variant="outline">Map</SubmitButton>
    </ActionForm>
  )
}

export function UnmapButton({ resourceId, objectiveId, code }: { resourceId: string; objectiveId: string; code: string }) {
  return (
    <ActionForm action={unmapObjectiveAction}>
      <input type="hidden" name="resourceId" value={resourceId} />
      <input type="hidden" name="objectiveId" value={objectiveId} />
      <Button type="submit" variant="ghost" size="icon-sm" aria-label={`Remove mapping to ${code}`}><Trash2Icon /></Button>
    </ActionForm>
  )
}
