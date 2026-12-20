import type { ResourceStatus, ResourceType, Subject, YearGroup } from "@/generated/prisma/enums"

export const RESOURCE_TYPES: ResourceType[] = [
  "WORKBOOK", "WORKSHEET", "LESSON_PLAN", "DECODABLE_TEXT", "FLASHCARDS", "MANIPULATIVE", "SLIDES", "PRACTICE_QUESTIONS", "MARK_SCHEME",
]
export const RESOURCE_TYPE_LABEL: Record<ResourceType, string> = {
  WORKBOOK: "Workbook", WORKSHEET: "Worksheet", LESSON_PLAN: "Lesson plan", DECODABLE_TEXT: "Decodable text",
  FLASHCARDS: "Flashcards", MANIPULATIVE: "Manipulative", SLIDES: "Slides", PRACTICE_QUESTIONS: "Practice questions", MARK_SCHEME: "Mark scheme",
}
export const RESOURCE_STATUSES: ResourceStatus[] = ["DRAFT", "REVIEW", "APPROVED", "PUBLISHED", "RETIRED"]
export const LEVELS = ["EMERGING", "DEVELOPING", "SECURE", "EXTENDING"] as const
export const LICENCES = ["ORIGINAL", "OWNED", "LICENSED", "OPEN"] as const
export const PRINTABLE_LICENCES = ["ORIGINAL", "OWNED", "OPEN"]

/** Allowed lifecycle transitions (RES-03). */
export const NEXT_STATUS: Record<ResourceStatus, ResourceStatus[]> = {
  DRAFT: ["REVIEW"],
  REVIEW: ["APPROVED", "DRAFT"],
  APPROVED: ["PUBLISHED", "REVIEW"],
  PUBLISHED: ["RETIRED"],
  RETIRED: ["DRAFT"],
}

/**
 * Parse a natural search such as "Year 3 fractions developing 10 minutes" into
 * structured filters plus remaining free-text terms.
 */
export function parseResourceQuery(q: string) {
  let rest = ` ${q.toLowerCase()} `
  let year: YearGroup | undefined
  let subject: Subject | undefined
  let level: string | undefined
  let maxDuration: number | undefined

  const ym = rest.match(/\b(?:year\s*|y)([1-6])\b/)
  if (ym) {
    year = `Y${ym[1]}` as YearGroup
    rest = rest.replace(ym[0], " ")
  } else if (/\b(reception|eyfs)\b/.test(rest)) {
    year = "RECEPTION"
    rest = rest.replace(/\b(reception|eyfs)\b/, " ")
  }
  const dm = rest.match(/\b(\d{1,3})\s*(?:mins?|minutes?|m)\b/)
  if (dm) {
    maxDuration = Number(dm[1])
    rest = rest.replace(dm[0], " ")
  }
  for (const l of LEVELS) {
    const re = new RegExp(`\\b${l.toLowerCase()}\\b`)
    if (re.test(rest)) {
      level = l
      rest = rest.replace(re, " ")
    }
  }
  const subj: [RegExp, Subject][] = [
    [/\b(maths|math|mathematics)\b/, "MATHS"],
    [/\bphonics\b/, "PHONICS"],
    [/\breading\b/, "READING"],
    [/\b(english|spag|grammar)\b/, "ENGLISH"],
  ]
  for (const [re, s] of subj) {
    if (re.test(rest)) {
      subject = s
      rest = rest.replace(re, " ")
      break
    }
  }
  const terms = rest
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9'-]/g, ""))
    .filter((t) => t.length > 1 && !["and", "the", "for", "with", "of", "a"].includes(t))
    // simple singularisation so "fractions" matches "fraction"
    .map((t) => (t.length > 4 && t.endsWith("s") ? t.slice(0, -1) : t))
  return { year, subject, level, maxDuration, terms }
}
