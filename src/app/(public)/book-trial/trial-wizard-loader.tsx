"use client"

import dynamic from "next/dynamic"
import { Skeleton } from "@/components/ui/skeleton"

// Client-only: the wizard restores saved inputs from sessionStorage on first render.
const TrialWizard = dynamic(() => import("./trial-wizard"), {
  ssr: false,
  loading: () => (
    <div className="space-y-4" aria-busy="true" aria-label="Loading booking form">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-2 w-full" />
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  ),
})

export function TrialWizardLoader(props: { priceText: string; holdMinutes: number }) {
  return <TrialWizard {...props} />
}
