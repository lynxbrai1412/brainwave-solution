// Shared, client-safe labels and domain constants.
import type {
  AttendanceStatus,
  BookingStatus,
  EnquiryStatus,
  InvoiceStatus,
  MasteryLevel,
  PaymentStatus,
  ReportStatus,
  Role,
  Subject,
  YearGroup,
} from "@/generated/prisma/enums"

export const ORG_NAME = "Study Sprouts Tutoring"
export const ORG_TOWN = "Rochester, Kent"
export const TIMEZONE = "Europe/London"

/** Hard service cap per face-to-face occurrence (SCH-03). Never configurable above 4. */
export const MAX_SEATS = 4

/** Tutors can start a session and take the register from this many minutes before it begins. */
export const CHECK_IN_OPENS_MINUTES = 30

export function checkInOpen(startsAt: Date, now: Date = new Date()) {
  return startsAt.getTime() - CHECK_IN_OPENS_MINUTES * 60_000 <= now.getTime()
}

export const YEAR_GROUPS: YearGroup[] = ["RECEPTION", "Y1", "Y2", "Y3", "Y4", "Y5", "Y6"]
export const SUBJECTS: Subject[] = ["PHONICS", "READING", "MATHS", "ENGLISH"]

export const YEAR_LABEL: Record<YearGroup, string> = {
  RECEPTION: "Reception",
  Y1: "Year 1",
  Y2: "Year 2",
  Y3: "Year 3",
  Y4: "Year 4",
  Y5: "Year 5",
  Y6: "Year 6",
}

export const YEAR_SHORT: Record<YearGroup, string> = {
  RECEPTION: "R",
  Y1: "Y1",
  Y2: "Y2",
  Y3: "Y3",
  Y4: "Y4",
  Y5: "Y5",
  Y6: "Y6",
}

export const KEY_STAGE: Record<YearGroup, string> = {
  RECEPTION: "EYFS",
  Y1: "KS1",
  Y2: "KS1",
  Y3: "KS2",
  Y4: "KS2",
  Y5: "KS2",
  Y6: "KS2",
}

export const SUBJECT_LABEL: Record<Subject, string> = {
  PHONICS: "Phonics",
  READING: "Reading",
  MATHS: "Maths",
  ENGLISH: "English",
}

export type YearBand = "LOWER" | "UPPER"

/** Price band depends on school year only — never on assessed learning level (CUR-04). */
export function yearBand(year: YearGroup): YearBand {
  return year === "RECEPTION" || year === "Y1" || year === "Y2" ? "LOWER" : "UPPER"
}

export const BAND_LABEL: Record<YearBand, string> = {
  LOWER: "Reception–Year 2",
  UPPER: "Year 3–Year 6",
}

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner / admin",
  INSTRUCTOR: "Instructor",
  SAFEGUARDING_LEAD: "Safeguarding lead",
  FINANCE: "Finance support",
  PARENT: "Parent / guardian",
}

export const STAFF_ROLES: Role[] = ["OWNER", "INSTRUCTOR", "SAFEGUARDING_LEAD", "FINANCE"]

export const ENQUIRY_STATUS_LABEL: Record<EnquiryStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  TRIAL_OFFERED: "Trial offered",
  PAYMENT_PENDING: "Payment pending",
  TRIAL_BOOKED: "Trial booked",
  ATTENDED: "Attended",
  NO_SHOW: "No-show",
  CANCELLED: "Cancelled",
  ASSESSED: "Assessed",
  PLACEMENT_PROPOSED: "Placement proposed",
  ENROLLED: "Enrolled",
  CLOSED: "Closed",
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  HELD: "Held",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  RESCHEDULED: "Rescheduled",
  COMPLETED: "Completed",
}

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  NOT_RECORDED: "Not recorded",
  PRESENT: "Present",
  LATE: "Late",
  ABSENT: "Absent",
  EXCUSED: "Excused",
  TUTOR_CANCELLED: "Tutor cancelled",
}

export const MASTERY_LABEL: Record<MasteryLevel, string> = {
  NOT_ASSESSED: "Not assessed",
  EMERGING: "Emerging",
  DEVELOPING: "Developing",
  SECURE: "Secure",
  EXTENDING: "Extending",
}

export const MASTERY_DESCRIPTION: Record<MasteryLevel, string> = {
  NOT_ASSESSED: "No evidence recorded yet — never treated as zero.",
  EMERGING: "Needs substantial support.",
  DEVELOPING: "Partial independent application.",
  SECURE: "Consistent independent evidence across suitable tasks.",
  EXTENDING: "Transfers the skill to unfamiliar contexts.",
}

export const MASTERY_ORDER: MasteryLevel[] = [
  "NOT_ASSESSED",
  "EMERGING",
  "DEVELOPING",
  "SECURE",
  "EXTENDING",
]

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  DRAFT: "Draft",
  AWAITING_APPROVAL: "Awaiting approval",
  APPROVED: "Approved",
  SENT: "Sent",
  FAILED: "Send failed",
  HELD: "Held",
  SUPERSEDED: "Superseded",
}

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  DRAFT: "Draft",
  ISSUED: "Issued",
  PART_PAID: "Part paid",
  PAID: "Paid",
  VOID: "Void",
}

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  INITIATED: "Initiated",
  PENDING: "Pending",
  SUCCEEDED: "Succeeded",
  FAILED: "Failed",
  DISPUTED: "Disputed",
  PART_REFUNDED: "Part refunded",
  REFUNDED: "Refunded",
}

export const DAY_LABEL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/** Default operating settings; overridable via Setting table. */
export const DEFAULT_SETTINGS = {
  trialHoldMinutes: 15,
  trialDurationMins: 45,
  cancellationWindowHours: 24,
  makeUpExpiryDays: 28,
  reportCutoffDay: 5, // Friday
  reportCutoffTime: "17:00",
  reminderHoursBefore: 24,
  invoiceDueDays: 7,
  waitlistOfferHours: 24,
  bankName: "Study Sprouts Tutoring",
  bankSortCode: "00-00-00",
  bankAccount: "00000000",
} as const

export type OperatingSettings = { -readonly [K in keyof typeof DEFAULT_SETTINGS]: (typeof DEFAULT_SETTINGS)[K] extends number ? number : string }
