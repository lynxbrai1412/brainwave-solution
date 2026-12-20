import { AlertTriangleIcon, CheckCircle2Icon, HeartPulseIcon, LockIcon, PhoneIcon, ShieldAlertIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import type { WsLearner } from "../_lib/types"

/** Pre-session readiness (SAFE-02): emergency contact, terms, alerts — text + icon, never colour alone. */
export function ReadinessStrip({ learners, restricted }: { learners: WsLearner[]; restricted: boolean }) {
  if (!learners.length) return null
  return (
    <section aria-label="Readiness checks" className="mb-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {learners.map((l) => {
        const r = l.readiness
        const issues = [!r.emergency && "No emergency contact", !r.terms && "Terms not accepted"].filter(Boolean) as string[]
        const ready = issues.length === 0
        return (
          <div key={l.bookingId} className={cn("rounded-xl border bg-card p-3 text-sm", !ready && "border-warning/50 bg-warning/10")}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{l.name.split(" ")[0]}</span>
              {ready ? (
                <span className="inline-flex items-center gap-1 text-xs text-success"><CheckCircle2Icon className="size-3.5" /> Ready</span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-warning-foreground dark:text-warning"><AlertTriangleIcon className="size-3.5" /> Not ready</span>
              )}
            </div>
            <ul className="mt-1.5 space-y-1 text-xs">
              {issues.map((i) => <li key={i} className="flex items-center gap-1.5"><PhoneIcon className="size-3" /> {i}</li>)}
              {r.allergies && <li className="flex items-start gap-1.5 font-medium text-destructive"><ShieldAlertIcon className="mt-0.5 size-3 shrink-0" /> Allergy: {r.allergies}</li>}
              {r.medical && <li className="flex items-start gap-1.5 text-destructive"><HeartPulseIcon className="mt-0.5 size-3 shrink-0" /> {r.medical}</li>}
              {r.support && <li className="text-muted-foreground">Support: {r.support}</li>}
              {r.adjustments && <li className="text-muted-foreground">Adjustments: {r.adjustments}</li>}
              {r.restrictedHidden && !restricted && <li className="flex items-center gap-1.5 text-muted-foreground"><LockIcon className="size-3" /> Restricted notes — ask the owner</li>}
              {r.imageConsent === false && <li className="text-muted-foreground">No photos of work</li>}
              {ready && !r.allergies && !r.medical && !r.support && !r.adjustments && <li className="text-muted-foreground">Emergency contact and terms in place</li>}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
