// Shared server-action result type for forms (client-safe).
export type ActionResult<T = unknown> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> }

export const idle: ActionResult = { ok: true }

export function fail(error: unknown, fieldErrors?: Record<string, string[] | undefined>): ActionResult<never> {
  const msg = error instanceof Error ? error.message : typeof error === "string" ? error : "Something went wrong"
  // Translate DB seat-cap trigger into plain English.
  if (msg.includes("SEAT_CAP_EXCEEDED")) return { ok: false, error: "Sorry — that session is full (maximum four children)." }
  if (msg.includes("booking_one_active_seat_per_child")) return { ok: false, error: "This child already has a seat in that session." }
  return { ok: false, error: msg, fieldErrors }
}
