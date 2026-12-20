import "server-only"
import { audit } from "@/lib/server/audit"
import type { CurrentUser } from "@/lib/server/auth"

/** Every safeguarding view is logged to the restricted audit trail. */
export async function logRestrictedView(user: CurrentUser, what: string, entityId?: string) {
  await audit({ actor: user, action: "safeguarding.view", entityType: "Safeguarding", entityId, summary: `Viewed ${what}`, restricted: true })
}

export const INCIDENT_CATEGORIES = ["CONCERN", "COLLECTION", "ACCIDENT", "BEHAVIOUR", "MEDICAL", "OTHER"] as const
export const CATEGORY_LABEL: Record<string, string> = {
  CONCERN: "Welfare concern", COLLECTION: "Collection", ACCIDENT: "Accident / injury", BEHAVIOUR: "Behaviour", MEDICAL: "Medical", OTHER: "Other",
}
export const STAFF_CHECK_TYPES: Record<string, string> = {
  DBS_ENHANCED: "Enhanced DBS (with barred list)",
  SAFEGUARDING_TRAINING: "Safeguarding training",
  FIRST_AID: "First aid",
  PAEDIATRIC_FIRST_AID: "Paediatric first aid",
}
