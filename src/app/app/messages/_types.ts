export const CATEGORY_LABEL: Record<string, string> = {
  QUESTION: "Question",
  CALL_REQUEST: "Call request",
  COMPLAINT: "Complaint",
  GOAL_SUGGESTION: "Goal suggestion",
  BOOKING_CHANGE: "Booking change",
  CONCERN: "Concern",
}
export const THREAD_STATUS_LABEL: Record<string, string> = {
  OPEN: "Needs reply",
  AWAITING_PARENT: "Awaiting parent",
  RESOLVED: "Resolved",
}
export const THREAD_STATUS_TONE = { OPEN: "info", AWAITING_PARENT: "warning", RESOLVED: "neutral" } as const
