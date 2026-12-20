import type { IncidentStatus } from "@/generated/prisma/enums"

/** Allowed incident status transitions — incidents are never deleted. */
export const NEXT_STATUS: Record<IncidentStatus, IncidentStatus[]> = {
  OPEN: ["ACTION_REQUIRED", "REFERRED", "RESOLVED"],
  ACTION_REQUIRED: ["REFERRED", "RESOLVED"],
  REFERRED: ["ACTION_REQUIRED", "RESOLVED"],
  RESOLVED: ["REVIEWED", "ACTION_REQUIRED"],
  REVIEWED: ["ACTION_REQUIRED"],
}

export const INCIDENT_STATUS_LABEL: Record<IncidentStatus, string> = {
  OPEN: "Open", ACTION_REQUIRED: "Action required", REFERRED: "Referred", RESOLVED: "Resolved", REVIEWED: "Reviewed",
}
