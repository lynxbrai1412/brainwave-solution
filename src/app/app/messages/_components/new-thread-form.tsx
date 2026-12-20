"use client"

import { useMemo, useState } from "react"
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react"
import { ActionForm } from "@/components/app/action-form"
import { SubmitButton } from "@/components/app/submit-button"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { newThreadAction } from "../actions"
import { CATEGORY_LABEL } from "../_types"

type G = { id: string; name: string; email: string; learners: { id: string; name: string }[] }

export function NewThreadForm({ guardians, defaultGuardianId, defaultLearnerId, allowConcern }: { guardians: G[]; defaultGuardianId?: string; defaultLearnerId?: string; allowConcern: boolean }) {
  const [gid, setGid] = useState(guardians.some((g) => g.id === defaultGuardianId) ? defaultGuardianId! : "")
  const [open, setOpen] = useState(false)
  const g = useMemo(() => guardians.find((x) => x.id === gid), [guardians, gid])
  const [learnerId, setLearnerId] = useState(defaultLearnerId ?? "none")
  const lid = g?.learners.some((l) => l.id === learnerId) ? learnerId : "none"

  return (
    <Card>
      <CardContent>
        <ActionForm action={newThreadAction} refresh={false} className="space-y-4">
          {(state) => (
            <>
              <input type="hidden" name="guardianId" value={gid} />
              <div className="space-y-1.5">
                <Label>Family</Label>
                <Popover open={open} onOpenChange={setOpen}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
                      {g ? `${g.name} · ${g.email}` : "Choose a guardian…"}
                      <ChevronsUpDownIcon className="opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Search by name, email or child…" />
                      <CommandList>
                        <CommandEmpty>No family found.</CommandEmpty>
                        <CommandGroup>
                          {guardians.map((x) => (
                            <CommandItem key={x.id} value={`${x.name} ${x.email} ${x.learners.map((l) => l.name).join(" ")}`} onSelect={() => { setGid(x.id); setOpen(false) }}>
                              <CheckIcon className={cn(x.id === gid ? "opacity-100" : "opacity-0")} />
                              <span className="flex flex-col">
                                <span>{x.name}</span>
                                <span className="text-xs text-muted-foreground">{x.email}{x.learners.length ? ` · ${x.learners.map((l) => l.name).join(", ")}` : ""}</span>
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {!state.ok && "fieldErrors" in state && state.fieldErrors?.guardianId && <p className="text-sm text-destructive">{state.fieldErrors.guardianId[0]}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="category">Topic</Label>
                  <Select name="category" defaultValue="QUESTION">
                    <SelectTrigger id="category" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(CATEGORY_LABEL).filter(([k]) => allowConcern || k !== "CONCERN").map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="learnerId">About (optional)</Label>
                  <Select name="learnerId" value={lid} onValueChange={setLearnerId} disabled={!g?.learners.length}>
                    <SelectTrigger id="learnerId" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">General / whole family</SelectItem>
                      {g?.learners.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="subject">Subject</Label>
                <Input id="subject" name="subject" maxLength={120} required placeholder="e.g. Moving Thursday's session" />
                <p className="text-xs text-muted-foreground">Shown in the portal only — the email notification never includes the subject or message.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="body">Message</Label>
                <Textarea id="body" name="body" rows={6} required />
              </div>
              <div className="flex justify-end">
                <SubmitButton pendingText="Sending…" disabled={!gid}>Send message</SubmitButton>
              </div>
            </>
          )}
        </ActionForm>
      </CardContent>
    </Card>
  )
}
