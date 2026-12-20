import { cn } from "@/lib/utils"

export function SproutMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path d="M16 25v-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="text-primary-foreground" />
      <path d="M16 16c0-4.4-3.2-7-7.5-7 0 4.4 3.1 7 7.5 7Z" className="fill-primary-foreground/90" />
      <path d="M16 14.5c0-4 2.9-6.5 7-6.5 0 4-2.9 6.5-7 6.5Z" className="fill-primary-foreground/70" />
    </svg>
  )
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <SproutMark />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[1.05rem] font-semibold tracking-tight">Study Sprouts</span>
          <span className="text-[0.68rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">Tutoring · Rochester</span>
        </span>
      )}
    </span>
  )
}
