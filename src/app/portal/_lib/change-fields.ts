export const CHANGE_FIELDS = {
  emergencyContact: "Emergency contact",
  allergies: "Allergies",
  medicalNotes: "Medical / emergency instructions",
  supportNeeds: "Support needs or adjustments",
  yearGroup: "School year",
  school: "School",
  collectors: "Authorised collectors",
  other: "Something else",
} as const

export type ChangeField = keyof typeof CHANGE_FIELDS
