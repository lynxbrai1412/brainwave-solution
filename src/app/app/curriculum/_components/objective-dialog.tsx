"use client"

import { useState } from "react"
import { PlusIcon, PencilIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ObjectiveForm, type ObjectiveFormValues } from "./objective-form"

export function ObjectiveDialog({ initial }: { initial?: ObjectiveFormValues }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {initial?.id ? (
          <Button variant="outline" size="sm"><PencilIcon /> Edit</Button>
        ) : (
          <Button size="sm"><PlusIcon /> Add objective</Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial?.id ? `Edit ${initial.code}` : "Add objective"}</DialogTitle>
          <DialogDescription>Objectives are versioned granular skills used for planning, evidence and reporting.</DialogDescription>
        </DialogHeader>
        <ObjectiveForm initial={initial} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
