import type { AttendanceStatus, MasteryLevel, Subject, YearGroup } from "@/generated/prisma/enums"

export type WsEvidence = {
  id: string
  objectiveId: string | null
  level: MasteryLevel
  independence: string | null
  confidence: number | null
  scoreNum: number | null
  scoreDen: number | null
  workbookPages: string | null
  observation: string | null
  misconceptions: string | null
  homework: string | null
  nextAction: string | null
  updatedAt: string
}

export type WsCollector = { value: string; label: string; hint?: string | null; restrictions?: string | null }

export type WsLearner = {
  bookingId: string
  learnerId: string
  name: string
  yearGroup: YearGroup
  type: "TRIAL" | "REGULAR" | "MAKEUP"
  bookingStatus: string
  attendance: AttendanceStatus
  checkInAt: string | null
  checkOutAt: string | null
  collectedByName: string | null
  collectionVerified: boolean
  collectionNote: string | null
  attendanceReason: string | null
  collectors: WsCollector[]
  readiness: {
    emergency: boolean
    terms: boolean
    imageConsent: boolean | null
    allergies: string | null
    medical: string | null
    support: string | null
    adjustments: string | null
    restrictedHidden: boolean
  }
  evidence: WsEvidence[]
}

export type WsObjective = { id: string; code: string; description: string; yearGroup: YearGroup; subject: Subject; strand: string; rubric: string | null }

export type WsSection = { key: string; title: string; minutes: number; notes?: string }
