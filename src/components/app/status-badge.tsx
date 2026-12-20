import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "primary"

const TONE: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-transparent",
  success: "bg-success/12 text-success border-success/25 dark:bg-success/20",
  warning: "bg-warning/20 text-warning-foreground border-warning/40 dark:text-warning",
  danger: "bg-destructive/10 text-destructive border-destructive/25",
  info: "bg-info/10 text-info border-info/25",
  primary: "bg-primary/10 text-primary border-primary/25",
}

const STATUS_TONE: Record<string, Tone> = {
  // generic
  ACTIVE: "success", OPEN: "info", CLOSED: "neutral", DRAFT: "neutral", PENDING: "warning",
  // booking / attendance
  HELD: "warning", CONFIRMED: "success", CANCELLED: "neutral", RESCHEDULED: "info", COMPLETED: "primary",
  PRESENT: "success", LATE: "warning", ABSENT: "danger", EXCUSED: "neutral", TUTOR_CANCELLED: "neutral", NOT_RECORDED: "neutral",
  SCHEDULED: "info", IN_PROGRESS: "warning", DELIVERED: "primary",
  // enquiry
  NEW: "info", CONTACTED: "neutral", TRIAL_OFFERED: "info", PAYMENT_PENDING: "warning", TRIAL_BOOKED: "success",
  ATTENDED: "primary", NO_SHOW: "danger", ASSESSED: "primary", PLACEMENT_PROPOSED: "info", ENROLLED: "success",
  // finance
  ISSUED: "info", PART_PAID: "warning", PAID: "success", VOID: "neutral", OVERDUE: "danger",
  INITIATED: "neutral", SUCCEEDED: "success", FAILED: "danger", DISPUTED: "danger", PART_REFUNDED: "warning", REFUNDED: "neutral",
  // reports
  AWAITING_APPROVAL: "warning", APPROVED: "info", SENT: "success", SUPERSEDED: "neutral",
  // mastery
  NOT_ASSESSED: "neutral", EMERGING: "warning", DEVELOPING: "info", SECURE: "success", EXTENDING: "primary",
  // incidents
  ACTION_REQUIRED: "danger", REFERRED: "warning", RESOLVED: "success", REVIEWED: "neutral",
  // learner / enrolment
  ENQUIRY: "info", TRIAL: "info", PAUSED: "warning", WITHDRAWN: "neutral", INACTIVE: "neutral", PROPOSED: "info", DECLINED: "neutral",
  WAITING: "info", OFFERED: "warning", ACCEPTED: "success", EXPIRED: "neutral",
  DEAD: "danger",
}

function humanise(s: string) {
  return s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ")
}

/** Text + colour badge — status is never conveyed by colour alone (UX rules). */
export function StatusBadge({
  status,
  label,
  tone,
  className,
}: {
  status: string
  label?: string
  tone?: Tone
  className?: string
}) {
  const t = tone ?? STATUS_TONE[status] ?? "neutral"
  return (
    <Badge variant="outline" className={cn("font-medium", TONE[t], className)}>
      {label ?? humanise(status)}
    </Badge>
  )
}
