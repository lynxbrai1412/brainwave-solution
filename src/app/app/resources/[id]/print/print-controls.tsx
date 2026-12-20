"use client"

import { useRouter, usePathname } from "next/navigation"
import { PrinterIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"

export function PrintControls({ includeAnswers, extraLarge, hasAnswers }: { includeAnswers: boolean; extraLarge: boolean; hasAnswers: boolean }) {
  const router = useRouter()
  const pathname = usePathname()
  const go = (answers: boolean, large: boolean) => {
    const p = new URLSearchParams()
    if (answers) p.set("answers", "1")
    if (large) p.set("large", "1")
    router.replace(`${pathname}?${p.toString()}`)
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      {hasAnswers && (
        <div className="flex items-center gap-2">
          <Switch id="answers" checked={includeAnswers} onCheckedChange={(c) => go(c, extraLarge)} />
          <Label htmlFor="answers">Include answer key (separate page)</Label>
        </div>
      )}
      <div className="flex items-center gap-2">
        <Switch id="large" checked={extraLarge} onCheckedChange={(c) => go(includeAnswers, c)} />
        <Label htmlFor="large">Extra-large print</Label>
      </div>
      <Button size="sm" onClick={() => window.print()}><PrinterIcon /> Print</Button>
    </div>
  )
}
