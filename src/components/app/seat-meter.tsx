import { cn } from "@/lib/utils"
import { MAX_SEATS } from "@/lib/constants"

/** Occupancy 0–4 with visible text (not colour alone). */
export function SeatMeter({ taken, capacity = MAX_SEATS, className, showLabel = true }: { taken: number; capacity?: number; className?: string; showLabel?: boolean }) {
  const cap = Math.min(capacity, MAX_SEATS)
  const full = taken >= cap
  return (
    <span className={cn("inline-flex items-center gap-2", className)} aria-label={`${taken} of ${cap} seats taken`}>
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: cap }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "size-2.5 rounded-full border",
              i < taken ? (full ? "border-warning bg-warning" : "border-primary bg-primary") : "border-border bg-muted",
            )}
          />
        ))}
      </span>
      {showLabel && (
        <span className={cn("text-xs tabular-nums", full ? "font-medium text-warning-foreground dark:text-warning" : "text-muted-foreground")}>
          {taken}/{cap}{full ? " full" : ""}
        </span>
      )}
    </span>
  )
}
