import Link from "next/link"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export function StatCard({
  label,
  value,
  hint,
  icon,
  href,
  tone = "default",
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ReactNode
  href?: string
  tone?: "default" | "warning" | "danger" | "success"
}) {
  const body = (
    <Card className={cn("gap-0 py-4 transition-colors", href && "hover:border-primary/40 hover:bg-accent/30")}>
      <CardContent className="flex items-start justify-between gap-3 px-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p
            className={cn(
              "text-2xl font-semibold tabular-nums",
              tone === "warning" && "text-warning-foreground dark:text-warning",
              tone === "danger" && "text-destructive",
              tone === "success" && "text-success",
            )}
          >
            {value}
          </p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        {icon && <div className="rounded-lg bg-primary/10 p-2 text-primary [&_svg]:size-4">{icon}</div>}
      </CardContent>
    </Card>
  )
  return href ? <Link href={href} className="block rounded-xl focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body
}
