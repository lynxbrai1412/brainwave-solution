"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import type { ActionResult } from "@/lib/action"

type Variant = React.ComponentProps<typeof Button>["variant"]

/** Button that opens a dialog containing a server-action form; closes on success. */
export function DialogForm({
  action,
  trigger,
  triggerVariant = "outline",
  triggerSize = "sm",
  triggerIcon,
  title,
  description,
  submitLabel = "Save",
  submitVariant,
  hidden,
  children,
  wide,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>
  trigger: React.ReactNode
  triggerVariant?: Variant
  triggerSize?: React.ComponentProps<typeof Button>["size"]
  triggerIcon?: React.ReactNode
  title: string
  description?: React.ReactNode
  submitLabel?: string
  submitVariant?: Variant
  hidden?: Record<string, string>
  children?: React.ReactNode
  wide?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size={triggerSize}>
          {triggerIcon}
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className={wide ? "sm:max-w-2xl" : "sm:max-w-lg"}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <ActionForm action={action} onSuccess={() => setOpen(false)} className="space-y-4">
          {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          {children}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <SubmitButton variant={submitVariant}>{submitLabel}</SubmitButton>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  )
}

/** Inline one-button form (e.g. "Mark contacted"). */
export function InlineAction({
  action,
  hidden,
  children,
  variant = "outline",
  size = "sm",
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>
  hidden?: Record<string, string>
  children: React.ReactNode
  variant?: Variant
  size?: React.ComponentProps<typeof Button>["size"]
}) {
  return (
    <ActionForm action={action} className="inline-flex">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <SubmitButton variant={variant} size={size}>{children}</SubmitButton>
    </ActionForm>
  )
}
