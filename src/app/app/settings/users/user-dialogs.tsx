"use client"

import * as React from "react"
import { useActionState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { CopyIcon, KeyRoundIcon, UserPlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field"
import { SubmitButton } from "@/components/app/submit-button"
import type { ActionResult } from "@/lib/action"
import { createStaffAction, resetUserPasswordAction } from "../actions"

const ROLES = [
  { value: "OWNER", label: "Owner / admin", help: "Full configuration, finance and exports" },
  { value: "INSTRUCTOR", label: "Instructor", help: "Assigned groups, learners, sessions and reports" },
  { value: "SAFEGUARDING_LEAD", label: "Safeguarding lead", help: "Restricted incidents and access logs" },
  { value: "FINANCE", label: "Finance support", help: "Invoices, payments and reconciliation only" },
]

export function RoleCheckboxes({ selected = [], idPrefix }: { selected?: string[]; idPrefix: string }) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Roles</FieldLegend>
      <div className="space-y-2">
        {ROLES.map((r) => (
          <Field key={r.value} orientation="horizontal">
            <Checkbox id={`${idPrefix}-${r.value}`} name="roles" value={r.value} defaultChecked={selected.includes(r.value)} />
            <FieldLabel htmlFor={`${idPrefix}-${r.value}`} className="font-normal">
              <span><span className="font-medium">{r.label}</span> <span className="text-muted-foreground">— {r.help}</span></span>
            </FieldLabel>
          </Field>
        ))}
      </div>
    </FieldSet>
  )
}

function TempPassword({ value }: { value: string }) {
  return (
    <Alert>
      <KeyRoundIcon />
      <AlertTitle>Temporary password</AlertTitle>
      <AlertDescription className="space-y-2">
        <div className="flex items-center gap-2">
          <code className="rounded bg-muted px-2 py-1 font-mono text-sm text-foreground">{value}</code>
          <Button type="button" size="icon" variant="ghost" aria-label="Copy password" onClick={() => { navigator.clipboard.writeText(value); toast.success("Copied") }}><CopyIcon /></Button>
        </div>
        <p>Share it securely (not by email). It is shown once. Ask them to change it and enrol MFA at first sign-in.</p>
      </AlertDescription>
    </Alert>
  )
}

export function CreateStaffDialog() {
  const [open, setOpen] = React.useState(false)
  const [k, setK] = React.useState(0)
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setK((x) => x + 1) }}>
      <DialogTrigger asChild><Button><UserPlusIcon /> Add staff member</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a staff member</DialogTitle><DialogDescription>Grant only the roles they need (least privilege). Teaching staff need current suitability checks recorded under Safeguarding.</DialogDescription></DialogHeader>
        <CreateStaffForm key={k} />
      </DialogContent>
    </Dialog>
  )
}

function CreateStaffForm() {
  const [state, action] = useActionState(createStaffAction, { ok: true } as ActionResult<{ tempPassword: string }>)
  const router = useRouter()
  React.useEffect(() => {
    if (!state.ok) toast.error(state.error)
    else if (state.data?.tempPassword) router.refresh()
  }, [state, router])
  if (state.ok && state.data?.tempPassword) {
    return (
      <div className="space-y-4">
        <TempPassword value={state.data.tempPassword} />
        <DialogFooter><DialogClose asChild><Button>Done</Button></DialogClose></DialogFooter>
      </div>
    )
  }
  return (
    <form action={action} className="space-y-4">
      <Field><FieldLabel htmlFor="st-name">Full name</FieldLabel><Input id="st-name" name="name" required /></Field>
      <Field><FieldLabel htmlFor="st-email">Work email</FieldLabel><Input id="st-email" name="email" type="email" required /></Field>
      <RoleCheckboxes idPrefix="new" selected={["INSTRUCTOR"]} />
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
        <SubmitButton pendingText="Creating…">Create account</SubmitButton>
      </DialogFooter>
    </form>
  )
}

export function ResetPasswordDialog({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = React.useState(false)
  const [k, setK] = React.useState(0)
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setK((x) => x + 1) }}>
      <DialogTrigger asChild><Button size="sm" variant="ghost">Reset password</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Issue a temporary password for {name}?</DialogTitle><DialogDescription>Their current password stops working and all their sessions are signed out.</DialogDescription></DialogHeader>
        <ResetForm key={k} userId={userId} />
      </DialogContent>
    </Dialog>
  )
}

function ResetForm({ userId }: { userId: string }) {
  const [state, action] = useActionState(resetUserPasswordAction, { ok: true } as ActionResult<{ tempPassword: string }>)
  React.useEffect(() => { if (!state.ok) toast.error(state.error) }, [state])
  if (state.ok && state.data?.tempPassword) {
    return <div className="space-y-4"><TempPassword value={state.data.tempPassword} /><DialogFooter><DialogClose asChild><Button>Done</Button></DialogClose></DialogFooter></div>
  }
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="outline">Cancel</Button></DialogClose>
        <SubmitButton variant="destructive" pendingText="Issuing…">Issue temporary password</SubmitButton>
      </DialogFooter>
    </form>
  )
}
