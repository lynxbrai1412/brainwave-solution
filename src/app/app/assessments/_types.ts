import type { AssessmentType } from "@/generated/prisma/enums"

export const ASSESSMENT_TYPES: AssessmentType[] = [
  "BASELINE", "DIAGNOSTIC", "FORMATIVE", "EXIT_TICKET", "WORKBOOK_CHECK", "SPELLING", "ORAL_READING", "WRITING_RUBRIC", "TERM_REVIEW", "MOCK_PRACTICE",
]

export const ASSESSMENT_TYPE_LABEL: Record<AssessmentType, string> = {
  BASELINE: "Baseline",
  DIAGNOSTIC: "Diagnostic",
  FORMATIVE: "Formative",
  EXIT_TICKET: "Exit ticket",
  WORKBOOK_CHECK: "Workbook check",
  SPELLING: "Spelling / dictation",
  ORAL_READING: "Oral reading",
  WRITING_RUBRIC: "Writing rubric",
  TERM_REVIEW: "Term review",
  MOCK_PRACTICE: "Mock practice (Study Sprouts, not official)",
}

/** Case/space/punctuation-insensitive match against any valid answer (ASM-03). */
export function normaliseAnswer(s: string) {
  return s.toLowerCase().replace(/[£\s.,!?'"“”‘’]/g, "")
}

export function autoMark(response: string, expected: string[]) {
  if (!response.trim() || !expected.length) return null
  const r = normaliseAnswer(response)
  return expected.some((e) => normaliseAnswer(e) === r)
}
