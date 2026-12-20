"use client"

import { PrinterIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

export function PrintButton({ label = "Print / save as PDF" }: { label?: string }) {
  return (
    <Button variant="outline" className="no-print" onClick={() => window.print()}>
      <PrinterIcon /> {label}
    </Button>
  )
}
