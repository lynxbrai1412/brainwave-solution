"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import type { ActionResult } from "@/lib/action"

/**
 * A dialog wrapping a server-action form, with explicit confirmation copy.
 * Closes and refreshes on success; errors are toasted by ActionForm.
 */
export function ActionDialog({
  trigger,
  title,
  description,
  action,
  children,
  submitLabel = "Confirm",
  destructive,
  wide,
}: {
  trigger: React.ReactNode
  title: string
  description?: React.ReactNode
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>
  children?: React.ReactNode
  submitLabel?: string
  destructive?: boolean
  wide?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const [key, setKey] = React.useState(0)
  const [idem, setIdem] = React.useState("")
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setKey((k) => k + 1)
          setIdem(crypto.randomUUID())
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={wide ? "sm:max-w-2xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription asChild><div className="space-y-1 text-sm text-muted-foreground">{description}</div></DialogDescription>}
        </DialogHeader>
        <ActionForm key={key} action={action} onSuccess={() => setOpen(false)} className="space-y-4">
          <input type="hidden" name="idempotencyKey" value={idem} />
          {children}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">Cancel</Button>
            </DialogClose>
            <SubmitButton variant={destructive ? "destructive" : "default"} pendingText="Working…">{submitLabel}</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}
